import Link from 'next/link'

export default function NotFound() { return <main className="grid min-h-dvh place-content-center gap-4 p-6 text-center"><h1 className="text-3xl">This page doesn’t exist</h1><Link href="/" className="btn">Go to the feed</Link></main> }
