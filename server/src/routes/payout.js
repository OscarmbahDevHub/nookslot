const express = require('express')
const pool = require('../db')
const { requireAuth, requireRole } = require('../middleware/auth')
const { paystack } = require('../lib/paystack')

const router = express.Router()

// The share of each deposit that stays with the platform (you)
const parsed = Number.parseFloat(process.env.PLATFORM_COMMISSION_PERCENT)
const COMMISSION_PERCENT = Number.isFinite(parsed) && parsed > 0 && parsed < 50 ? parsed : 5

let bankCache = { at: 0, banks: null }

// List of Nigerian banks for the dropdown
router.get('/banks', requireAuth, requireRole('owner'), async (req, res) => {
  try {
    if (!bankCache.banks || Date.now() - bankCache.at > 60 * 60 * 1000) {
      const data = await paystack('/bank?country=nigeria&perPage=200')
      const seen = new Set()
      const banks = []
      for (const bank of data) {
        if (bank.active === false || seen.has(bank.code)) continue
        seen.add(bank.code)
        banks.push({ name: bank.name, code: bank.code })
      }
      banks.sort((a, b) => a.name.localeCompare(b.name))
      bankCache = { at: Date.now(), banks }
    }
    res.json(bankCache.banks)
  } catch (err) {
    console.error(err.message)
    res.status(502).json({ error: 'Could not load the list of banks' })
  }
})

// Owner sees where their money goes
router.get(
  '/businesses/:businessId/payout',
  requireAuth,
  requireRole('owner'),
  async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT paystack_subaccount, commission_percent,
                payout_bank_name, payout_account_name, payout_account_last4
         FROM businesses WHERE id = $1 AND owner_id = $2`,
        [req.params.businessId, req.user.id]
      )
      const business = result.rows[0]
      if (!business) {
        return res.status(404).json({ error: 'Business not found' })
      }
      res.json({
        connected: Boolean(business.paystack_subaccount),
        commission_percent: Number(business.commission_percent),
        platform_commission_percent: COMMISSION_PERCENT,
        bank_name: business.payout_bank_name,
        account_name: business.payout_account_name,
        account_last4: business.payout_account_last4,
      })
    } catch (err) {
      if (err.code === '22P02') {
        return res.status(400).json({ error: 'Invalid id' })
      }
      console.error(err)
      res.status(500).json({ error: 'Something went wrong' })
    }
  }
)

// Owner saves (or changes) the bank account that receives their share
router.put(
  '/businesses/:businessId/payout',
  requireAuth,
  requireRole('owner'),
  async (req, res) => {
    const { bank_code, account_number } = req.body

    if (!/^\d{3,6}$/.test(String(bank_code || ''))) {
      return res.status(400).json({ error: 'Please choose a bank' })
    }
    if (!/^\d{10}$/.test(String(account_number || ''))) {
      return res.status(400).json({ error: 'Account number must be exactly 10 digits' })
    }
    if (!process.env.PAYSTACK_SECRET_KEY) {
      return res.status(500).json({ error: 'Payments are not configured' })
    }

    try {
      const found = await pool.query(
        'SELECT id, name, paystack_subaccount FROM businesses WHERE id = $1 AND owner_id = $2',
        [req.params.businessId, req.user.id]
      )
      const business = found.rows[0]
      if (!business) {
        return res.status(404).json({ error: 'Business not found' })
      }

      const fields = {
        business_name: business.name,
        settlement_bank: String(bank_code),
        account_number: String(account_number),
        percentage_charge: COMMISSION_PERCENT,
      }

      let data
      if (business.paystack_subaccount) {
        data = await paystack(
          `/subaccount/${encodeURIComponent(business.paystack_subaccount)}`,
          { method: 'PUT', body: JSON.stringify(fields) }
        )
      } else {
        data = await paystack('/subaccount', {
          method: 'POST',
          body: JSON.stringify(fields),
        })
      }

      const subaccountCode = data.subaccount_code || business.paystack_subaccount
      const bankName = data.settlement_bank || null
      const accountName = data.account_name || null
      const last4 = String(account_number).slice(-4)

      await pool.query(
        `UPDATE businesses
         SET paystack_subaccount = $2, commission_percent = $3,
             payout_bank_name = $4, payout_account_name = $5, payout_account_last4 = $6
         WHERE id = $1`,
        [business.id, subaccountCode, COMMISSION_PERCENT, bankName, accountName, last4]
      )

      res.json({
        connected: true,
        commission_percent: COMMISSION_PERCENT,
        bank_name: bankName,
        account_name: accountName,
        account_last4: last4,
      })
    } catch (err) {
      if (err.code === '22P02') {
        return res.status(400).json({ error: 'Invalid id' })
      }
      if (err.status && err.status < 500) {
        return res.status(400).json({ error: `Paystack says: ${err.message}` })
      }
      console.error(err.message)
      res.status(500).json({ error: 'Could not save the bank account' })
    }
  }
)

module.exports = router