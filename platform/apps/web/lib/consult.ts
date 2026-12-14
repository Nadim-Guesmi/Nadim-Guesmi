'use client';
/**
 * Teleconsultation client: WebRTC peer connection with signaling relayed through the E-Doctour API.
 * The doctor always makes the offer. Each page load has its own session id (`sid`) so a refresh on either
 * side renegotiates cleanly instead of mixing old and new connection data.
 */
import { seal, openSealed, type IdentityKeys } from '@edoctour/crypto';
import { api } from './api';

export type Signal = { seq: number; from: string; kind: 'hello' | 'offer' | 'answer' | 'ice' | 'chat' | 'bye'; payload: any; at: string };
export type ChatMsg = { seq: number; mine: boolean; text: string; at: string };
export type JoinInfo = {
  appointment: { appointmentId: string; patientId: string; practitionerId: string; practitionerName: string; startsAt: string; consultState: string; minutes: number };
  role: 'patient' | 'practitioner'; me: string;
  peer: { userId: string; name: string; signPublic: string; boxPublic: string };
  iceServers: RTCIceServer[];
};

const enc = new TextEncoder(), dec = new TextDecoder();
export function sealChat(text: string, peerBox: string, me: IdentityKeys) {
  const body = enc.encode(JSON.stringify({ text, at: new Date().toISOString() }));
  return { toPeer: seal(body, peerBox), toSelf: seal(body, me.boxPublic) };
}
export function openChat(sig: Signal, myUserId: string, me: IdentityKeys): ChatMsg | null {
  const mine = sig.from === myUserId;
  try {
    const p = JSON.parse(dec.decode(openSealed(mine ? sig.payload.toSelf : sig.payload.toPeer, me.boxPublic, me.boxSecret)));
    return { seq: sig.seq, mine, text: String(p.text).slice(0, 2000), at: p.at };
  } catch { return null; }
}

export const send = (token: string, id: string, kind: Signal['kind'], payload: object) =>
  api<{ seq: number }>(`/consult/${id}/signals`, { token, body: { kind, payload } });
export const poll = (token: string, id: string, after: number) =>
  api<{ state: string; signals: Signal[] }>(`/consult/${id}/signals?after=${after}`, { token });

/** Camera and microphone, falling back to microphone only, then to nothing (chat still works). */
export async function getLocalMedia(): Promise<{ stream: MediaStream | null; video: boolean }> {
  if (!navigator.mediaDevices?.getUserMedia) return { stream: null, video: false };
  try { return { stream: await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: { echoCancellation: true, noiseSuppression: true } }), video: true }; }
  catch {
    try { return { stream: await navigator.mediaDevices.getUserMedia({ audio: true }), video: false }; }
    catch { return { stream: null, video: false }; }
  }
}
