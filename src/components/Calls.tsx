'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { callLength, type Person } from '@/lib/social'
import { type Signal, useHub } from './Provider'
import { Avatar } from './ui'

type Call = { id: string; person: Person; video: boolean; phase: 'ringing' | 'calling' | 'connecting' | 'live'; offer?: string }
const Context = createContext<{ start: (p: Person, video: boolean) => void; busy: boolean }>({ start: () => {}, busy: false })
export const useCalls = () => useContext(Context)

const STUN = process.env.NEXT_PUBLIC_STUN_URL ?? 'stun:stun.l.google.com:19302'
const RING_SECONDS = 30

/** Sends the finished connection details in one go, which keeps the exchange to two messages. */
const gathered = (pc: RTCPeerConnection) => new Promise<string>((done) => {
  const finish = () => done(pc.localDescription!.sdp), timer = setTimeout(finish, 2500)
  const look = () => { if (pc.iceGatheringState === 'complete') { clearTimeout(timer); finish() } }
  pc.addEventListener('icegatheringstatechange', look); look()
})

export default function Calls({ children }: { children: React.ReactNode }) {
  const { me, friends, onSignal } = useHub()
  const [call, setCall] = useState<Call | null>(null), [note, setNote] = useState(''), [mic, setMic] = useState(true), [camera, setCamera] = useState(true), [seconds, setSeconds] = useState(0)
  const [local, setLocal] = useState<MediaStream | null>(null), [remote, setRemote] = useState<MediaStream | null>(null)
  const pc = useRef<RTCPeerConnection | null>(null), media = useRef<MediaStream | null>(null), now = useRef<Call | null>(null)
  const isCurrent = useCallback((id: string) => now.current?.id === id, [])
  const put = useCallback((c: Call | null) => { now.current = c; setCall(c) }, [])

  const send = useCallback((to: string, call_id: string, kind: Signal['kind'], payload: Signal['payload'] = {}) => supabase.from('call_signals').insert({ from_user: me.id, to_user: to, call_id, kind, payload }), [me.id])
  const close = useCallback((text = '') => {
    pc.current?.close(); pc.current = null; media.current?.getTracks().forEach((t) => t.stop()); media.current = null
    setLocal(null); setRemote(null); setMic(true); setCamera(true); setSeconds(0); setNote(text); put(null)
  }, [put])
  const hangUp = useCallback((reason = 'ended', text = '') => { const c = now.current; if (c) void send(c.person.id, c.id, 'end', { reason }).then(() => {}); close(text) }, [close, send])

  const prepare = useCallback(async (video: boolean) => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: video && { width: { ideal: 1280 }, height: { ideal: 720 } } })
    const link = new RTCPeerConnection({ iceServers: STUN ? [{ urls: STUN }] : [] }); let lost: ReturnType<typeof setTimeout> | undefined
    if (!now.current) { stream.getTracks().forEach((t) => t.stop()); return null } // the other person gave up while we asked for the microphone
    media.current = stream; pc.current = link; setLocal(stream)
    stream.getTracks().forEach((t) => link.addTrack(t, stream)); link.ontrack = (e) => setRemote(e.streams[0])
    link.onconnectionstatechange = () => {
      clearTimeout(lost); if (pc.current !== link || !now.current) return
      if (link.connectionState === 'connected') put({ ...now.current, phase: 'live' })
      if (link.connectionState === 'failed') hangUp('ended', "The call couldn't connect. One of you may be on a network that blocks calls.")
      if (link.connectionState === 'disconnected') lost = setTimeout(() => hangUp('ended', 'The connection was lost.'), 8000)
    }
    return link
  }, [hangUp, put])
  const mediaProblem = (e: unknown, video: boolean) => (e instanceof DOMException && e.name === 'NotFoundError' ? `No ${video ? 'camera or ' : ''}microphone was found.` : `Allow the ${video ? 'camera and ' : ''}microphone in your browser, then try again.`)

  const start = useCallback(async (person: Person, video: boolean) => {
    if (now.current) return
    const id = crypto.randomUUID(); setNote(''); put({ id, person, video, phase: 'calling' })
    try {
      const link = await prepare(video); if (!link) return
      await link.setLocalDescription(await link.createOffer()); const sdp = await gathered(link)
      if (!isCurrent(id)) return
      const { error } = await send(person.id, id, 'offer', { sdp, video })
      if (error) close(error.code === 'PGRST205' || error.code === '42P01' ? "Calls aren't set up on this site yet." : "The call couldn't start. Please try again.")
    } catch (e) { close(mediaProblem(e, video)) }
  }, [close, isCurrent, prepare, put, send])

  const answer = useCallback(async () => {
    const c = now.current; if (!c?.offer) return
    put({ ...c, phase: 'connecting' })
    try {
      const link = await prepare(c.video); if (!link) return
      await link.setRemoteDescription({ type: 'offer', sdp: c.offer }); await link.setLocalDescription(await link.createAnswer())
      const { error } = await send(c.person.id, c.id, 'answer', { sdp: await gathered(link) }); if (error) throw error
    } catch (e) { hangUp('declined', mediaProblem(e, c.video)) }
  }, [hangUp, prepare, put, send])

  useEffect(() => onSignal((s) => {
    const c = now.current
    if (s.kind === 'offer') {
      const person = friends.find((f) => f.id === s.from_user); if (!person || !s.payload.sdp) return
      if (c) return void send(person.id, s.call_id, 'end', { reason: 'busy' }).then(() => {})
      setNote(''); return put({ id: s.call_id, person, video: !!s.payload.video, phase: 'ringing', offer: s.payload.sdp })
    }
    if (!c || c.id !== s.call_id || c.person.id !== s.from_user) return
    if (s.kind === 'answer' && s.payload.sdp) { put({ ...c, phase: 'connecting' }); void pc.current?.setRemoteDescription({ type: 'answer', sdp: s.payload.sdp }) }
    if (s.kind === 'end') close(s.payload.reason === 'busy' ? `${c.person.full_name} is on another call.` : s.payload.reason === 'declined' ? `${c.person.full_name} can’t talk right now.` : c.phase === 'ringing' ? `You missed a call from ${c.person.full_name}.` : 'Call ended.')
  }), [close, friends, onSignal, put, send])

  const phase = call?.phase
  useEffect(() => {
    if (phase === 'live') { const t = setInterval(() => setSeconds((s) => s + 1), 1000); return () => clearInterval(t) }
    if (phase !== 'calling' && phase !== 'ringing') return
    let sound: AudioContext | undefined
    const ring = () => { try { sound ??= new AudioContext(); for (const at of [0, 0.25]) { const o = sound.createOscillator(), g = sound.createGain(), t = sound.currentTime + at; o.frequency.value = phase === 'ringing' ? 880 : 440; o.connect(g).connect(sound.destination); g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.start(t); o.stop(t + 0.2) } } catch { /* no sound available */ } }
    ring(); const again = setInterval(ring, 2500), giveUp = setTimeout(() => (phase === 'calling' ? hangUp('ended', 'No answer.') : close('You missed a call.')), RING_SECONDS * 1000)
    return () => { clearInterval(again); clearTimeout(giveUp); void sound?.close() }
  }, [phase, hangUp, close])
  useEffect(() => { const leave = () => hangUp(); addEventListener('pagehide', leave); return () => removeEventListener('pagehide', leave) }, [hangUp])

  const flip = (kind: 'audio' | 'video', on: boolean) => { media.current?.getTracks().filter((t) => t.kind === kind).forEach((t) => { t.enabled = on }); (kind === 'audio' ? setMic : setCamera)(on) }
  const show = (stream: MediaStream | null) => (el: HTMLVideoElement | null) => { if (el && el.srcObject !== stream) el.srcObject = stream }
  const round = 'grid size-14 place-items-center rounded-full'

  return <Context.Provider value={{ start: (p, v) => void start(p, v), busy: !!call }}>
    {children}
    {call && <div role="dialog" aria-modal="true" aria-label={`Call with ${call.person.full_name}`} className="film fixed inset-0 z-50 flex flex-col items-center justify-between gap-4 !py-10 text-center">
      {remote && <video ref={show(remote)} autoPlay playsInline className={call.video ? 'absolute inset-x-0 inset-y-6 h-[calc(100%-3rem)] w-full object-contain' : 'hidden'} />}
      <div className="relative z-10 rounded bg-black/70 px-5 py-2"><h2 className="text-2xl">{call.person.full_name}</h2><p role="status">{phase === 'ringing' ? `${call.video ? 'Video call' : 'Call'} coming in` : phase === 'calling' ? 'Calling…' : phase === 'connecting' ? 'Connecting…' : <span role="timer">{callLength(seconds)}</span>}</p></div>
      {!(call.video && phase === 'live') && <Avatar person={call.person} size={144} />}
      {local && call.video && <video ref={show(local)} autoPlay playsInline muted aria-label="Your camera" className="absolute right-4 bottom-32 z-10 w-28 -scale-x-100 rounded-sm bg-black outline-2 outline-white sm:w-48" />}
      <div className="relative z-10 flex gap-4">
        {phase === 'ringing' ? <>
          <button autoFocus onClick={() => void answer()} aria-label="Answer" className={`${round} bg-[#1a7f45]`}><Phone aria-hidden /></button>
          <button onClick={() => hangUp('declined')} aria-label="Decline" className={`${round} bg-[#c42222]`}><PhoneOff aria-hidden /></button>
        </> : <>
          <button onClick={() => flip('audio', !mic)} aria-pressed={!mic} aria-label="Mute" className={`${round} ${mic ? 'bg-[#444]' : 'bg-white text-black'}`}>{mic ? <Mic aria-hidden /> : <MicOff aria-hidden />}</button>
          {call.video && <button onClick={() => flip('video', !camera)} aria-pressed={!camera} aria-label="Turn camera off" className={`${round} ${camera ? 'bg-[#444]' : 'bg-white text-black'}`}>{camera ? <Video aria-hidden /> : <VideoOff aria-hidden />}</button>}
          <button autoFocus onClick={() => hangUp()} aria-label="Hang up" className={`${round} bg-[#c42222]`}><PhoneOff aria-hidden /></button>
        </>}
      </div>
    </div>}
    {note && <div role="status" className="print fixed top-4 left-1/2 z-50 flex w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 items-center justify-between gap-3 p-4"><span>{note}</span><button className="link" onClick={() => setNote('')}>Close</button></div>}
  </Context.Provider>
}
