import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

export default function Home() {
  const [slug, setSlug] = useState('')
  const navigate = useNavigate()

  function handleSubmit(event) {
    event.preventDefault()
    const clean = slug.trim().toLowerCase()
    if (clean) navigate(`/b/${clean}`)
  }

  return (
    <section className="hero">
      <h1>Book. Pay. Done.</h1>
      <p className="muted">
        Find your salon, clinic or tutor and book a time in seconds.
      </p>
      <form className="search-form" onSubmit={handleSubmit}>
        <input
          className="input"
          placeholder="Business address, e.g. glow-salon"
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
        />
        <button className="btn" type="submit">
          Go
        </button>
      </form>
    </section>
  )
}