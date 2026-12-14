'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import type { IdentityKeys } from '@edoctour/crypto';
import { api, ApiError } from '@/lib/api';
import { myKeys } from '@/lib/clinical';
import { getLocalMedia, openChat, poll, sealChat, send, type ChatMsg, type JoinInfo, type Signal } from '@/lib/consult';
import { time } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useLang, useT } from '@/lib/i18n';
import { Avatar, ErrorLine, LinkButton, Loading, Pill } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { Mark } from '@/components/Logo';
import { LangSwitch } from '@/components/Shell';

type Conn = 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'ended';
const newSid = () => Math.random().toString(36).slice(2, 10);

export default function ConsultRoom() {
  const s = useSession();
  const t = useT();
  const { lang } = useLang();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [info, setInfo] = useState<JoinInfo | null>(null);
  const [conn, setConn] = useState<Conn>('waiting');
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [hasVideo, setHasVideo] = useState(false);
  const [remoteVideo, setRemoteVideo] = useState(false);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [draft, setDraft] = useState('');
  const [showChat, setShowChat] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);

  const selfRef = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const st = useRef({ sid: newSid(), peerSid: '', pc: null as RTCPeerConnection | null, local: null as MediaStream | null, after: 0, keys: null as IdentityKeys | null, pendingIce: [] as RTCIceCandidateInit[], started: false, stopped: false, connectedAt: 0 });

  const token = s?.token;
  const doctor = info?.role === 'practitioner';

  const sendSig = useCallback((kind: Signal['kind'], payload: object) => send(token!, id, kind, payload).catch(() => undefined), [token, id]);

  const closePc = () => { st.current.pc?.close(); st.current.pc = null; st.current.pendingIce = []; };

  /** A fresh peer connection, with our microphone and camera tracks attached. */
  const makePc = useCallback((j: JoinInfo) => {
    closePc();
    const pc = new RTCPeerConnection({ iceServers: j.iceServers });
    st.current.pc = pc;
    st.current.local?.getTracks().forEach((tr) => pc.addTrack(tr, st.current.local!));
    if (!st.current.local) { pc.addTransceiver('audio', { direction: 'recvonly' }); pc.addTransceiver('video', { direction: 'recvonly' }); }
    pc.onicecandidate = (e) => { if (e.candidate) sendSig('ice', { sid: st.current.sid, to: st.current.peerSid, c: e.candidate.toJSON() }); };
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      if (remoteRef.current && remoteRef.current.srcObject !== stream) remoteRef.current.srcObject = stream;
      if (e.track.kind === 'video') { setRemoteVideo(!e.track.muted); e.track.onmute = () => setRemoteVideo(false); e.track.onunmute = () => setRemoteVideo(true); }
    };
    pc.onconnectionstatechange = () => {
      const c = pc.connectionState;
      if (c === 'connected') { setConn('connected'); st.current.connectedAt ||= Date.now(); }
      else if (c === 'disconnected' || c === 'failed') {
        setConn('reconnecting');
        // The doctor restarts the negotiation; the patient waits for the new offer.
        if (j.role === 'practitioner' && c === 'failed') setTimeout(() => { if (st.current.pc === pc && !st.current.stopped) offer(j); }, 1500);
      }
    };
    return pc;
  }, [sendSig]); // eslint-disable-line react-hooks/exhaustive-deps

  const offer = useCallback(async (j: JoinInfo) => {
    if (!st.current.peerSid) return;
    const pc = makePc(j);
    setConn('connecting');
    await pc.setLocalDescription(await pc.createOffer());
    await sendSig('offer', { sid: st.current.sid, to: st.current.peerSid, sdp: pc.localDescription!.toJSON() });
  }, [makePc, sendSig]);

  const handle = useCallback(async (sig: Signal, j: JoinInfo, live: boolean) => {
    const me = st.current;
    if (sig.kind === 'chat') { const m = me.keys && openChat(sig, j.me, me.keys); if (m) setChat((c) => (c.some((x) => x.seq === m.seq) ? c : [...c, m])); return; }
    if (sig.kind === 'bye') { me.stopped = true; setConn('ended'); closePc(); return; }
    if (!live || sig.from === j.me) return;
    const p = sig.payload ?? {};
    if (sig.kind === 'hello') {
      me.peerSid = p.sid;
      if (j.role === 'practitioner') await offer(j);
      else if (!p.reply) await sendSig('hello', { sid: me.sid, reply: true });
      return;
    }
    if (p.to !== me.sid) return; // meant for an earlier page load
    if (sig.kind === 'offer' && j.role === 'patient') {
      me.peerSid = p.sid;
      const pc = makePc(j);
      setConn('connecting');
      await pc.setRemoteDescription(p.sdp);
      for (const c of me.pendingIce.splice(0)) await pc.addIceCandidate(c).catch(() => undefined);
      await pc.setLocalDescription(await pc.createAnswer());
      await sendSig('answer', { sid: me.sid, to: p.sid, sdp: pc.localDescription!.toJSON() });
    } else if (sig.kind === 'answer' && j.role === 'practitioner' && me.pc?.signalingState === 'have-local-offer' && p.sid === me.peerSid) {
      await me.pc.setRemoteDescription(p.sdp);
      for (const c of me.pendingIce.splice(0)) await me.pc.addIceCandidate(c).catch(() => undefined);
    } else if (sig.kind === 'ice' && p.sid === me.peerSid) {
      if (me.pc?.remoteDescription) await me.pc.addIceCandidate(p.c).catch(() => undefined);
      else me.pendingIce.push(p.c);
    }
  }, [makePc, offer, sendSig]);

  // Join, start the camera, replay the chat history, then announce ourselves and keep polling.
  useEffect(() => {
    if (!s || st.current.started) return;
    if (s.role !== 'patient' && s.role !== 'practitioner') { router.replace('/'); return; }
    st.current.started = true;
    let timer: ReturnType<typeof setTimeout>;
    (async () => {
      try {
        st.current.keys = await myKeys(s);
        const j = await api<JoinInfo>(`/consult/${id}/join`, { token: s.token, body: {} });
        setInfo(j);
        const media = await getLocalMedia();
        st.current.local = media.stream; setHasVideo(media.video); setCam(media.video);
        if (selfRef.current && media.stream) selfRef.current.srcObject = media.stream;
        if (!media.stream) setError(t({ ar: 'لم نتمكن من استعمال الكاميرا أو الميكروفون. اسمح بالوصول إليهما في المتصفح، أو تابع بالمحادثة الكتابية.', fr: 'Caméra et micro indisponibles. Autorisez-les dans le navigateur, ou continuez par messages.' }));
        const hist = await poll(s.token, id, 0);
        for (const sig of hist.signals) await handle(sig, j, false);
        st.current.after = hist.signals.at(-1)?.seq ?? 0;
        if (hist.state === 'ended') { setConn('ended'); return; }
        await sendSig('hello', { sid: st.current.sid });
        const loop = async () => {
          if (st.current.stopped) return;
          try {
            const r = await poll(s.token, id, st.current.after);
            for (const sig of r.signals) { st.current.after = sig.seq; await handle(sig, j, true); }
            if (r.state === 'ended') { st.current.stopped = true; setConn('ended'); closePc(); }
          } catch { /* transient: try again */ }
          if (!st.current.stopped) timer = setTimeout(loop, st.current.pc?.connectionState === 'connected' ? 2000 : 1000);
        };
        loop();
      } catch (e) {
        setError(e instanceof ApiError && e.code === 'consult_ended' ? t({ ar: 'انتهت هذه الاستشارة.', fr: 'Cette consultation est terminée.' })
          : e instanceof ApiError && e.status === 404 ? t({ ar: 'هذه الاستشارة غير موجودة أو ليست لك.', fr: 'Cette consultation n’existe pas ou ne vous concerne pas.' })
          : e instanceof ApiError && e.code === 'not_confirmed' ? t({ ar: 'هذا الموعد غير مؤكَّد بعد.', fr: 'Ce rendez-vous n’est pas encore confirmé.' })
          : t({ ar: 'تعذّر فتح الاستشارة على هذا الجهاز.', fr: 'La consultation n’a pas pu s’ouvrir sur cet appareil.' }));
        if (e instanceof ApiError && e.code === 'consult_ended') setConn('ended');
      }
    })();
    return () => { clearTimeout(timer); };
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { st.current.stopped = true; closePc(); st.current.local?.getTracks().forEach((tr) => tr.stop()); }, []);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [chat]);
  useEffect(() => {
    if (conn !== 'connected') return;
    const i = setInterval(() => setElapsed(Math.floor((Date.now() - st.current.connectedAt) / 1000)), 1000);
    return () => clearInterval(i);
  }, [conn]);
  useEffect(() => { if (conn === 'ended') st.current.local?.getTracks().forEach((tr) => tr.stop()); }, [conn]);

  const toggleMic = () => { st.current.local?.getAudioTracks().forEach((tr) => (tr.enabled = !mic)); setMic(!mic); };
  const toggleCam = () => { st.current.local?.getVideoTracks().forEach((tr) => (tr.enabled = !cam)); setCam(!cam); };

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !info || !st.current.keys) return;
    setDraft('');
    const payload = sealChat(text, info.peer.boxPublic, st.current.keys);
    const r = await send(token!, id, 'chat', payload).catch(() => null);
    if (r) setChat((c) => [...c, { seq: r.seq, mine: true, text, at: new Date().toISOString() }]);
    else setError(t({ ar: 'لم تُرسل الرسالة.', fr: 'Le message n’a pas été envoyé.' }));
  }

  async function hangUp() {
    if (doctor) {
      if (!confirm(t({ ar: 'إنهاء الاستشارة للطرفين؟ بعدها تكتب الملاحظة والوصفة.', fr: 'Terminer la consultation pour les deux ? Vous rédigerez ensuite la note et l’ordonnance.' }))) return;
      await api(`/consult/${id}/end`, { token: token!, body: {} }).catch(() => undefined);
      st.current.stopped = true; closePc();
      router.push(`/doctor/patients/${info!.appointment.patientId}?after=${id}`);
    } else {
      st.current.stopped = true; closePc();
      router.push('/appointments');
    }
  }

  if (s === undefined) return <div className="room"><div /><div className="stage"><Loading /></div><div /></div>;
  if (s === null) { if (typeof window !== 'undefined') router.replace(`/login?next=/consult/${id}`); return null; }
  const peerName = info?.peer.name ?? '';
  const mmss = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;
  const status = conn === 'connected' ? <Pill tone="live">{t({ ar: 'متصل', fr: 'En direct' })} <span className="num" dir="ltr">{mmss}</span></Pill>
    : conn === 'reconnecting' ? <Pill tone="warn">{t({ ar: 'نعيد الاتصال…', fr: 'Reconnexion…' })}</Pill>
    : conn === 'ended' ? <Pill>{t({ ar: 'انتهت', fr: 'Terminée' })}</Pill>
    : conn === 'connecting' ? <Pill tone="warn">{t({ ar: 'جارٍ الربط…', fr: 'Connexion…' })}</Pill>
    : <Pill>{doctor ? t({ ar: 'في انتظار المريض', fr: 'En attente du patient' }) : t({ ar: 'قاعة الانتظار', fr: 'Salle d’attente' })}</Pill>;

  return (
    <div className="room" data-testid="room" data-conn={conn}>
      <header className="room-bar">
        <Mark tone="onDark" size={28} />
        {info && (
          <div className="peer">
            <Avatar name={peerName} size="sm" />
            <p><strong><bdi>{peerName}</bdi></strong><br /><small>{t({ ar: 'استشارة بالفيديو', fr: 'Téléconsultation' })} · <span className="num" dir="ltr">{time(info.appointment.startsAt, lang)}</span></small></p>
          </div>
        )}
        {status}
        <div className="room-bar-end">
          <a className="small" href="tel:190" style={{ color: 'var(--coral-500)', fontWeight: 600 }}><Icon name="phone" size={16} /> {t({ ar: 'طارئ؟ 190', fr: 'Urgence ? 190' })}</a>
          <LangSwitch />
        </div>
      </header>

      <div className="room-body">
        <div className="stage">
          <video ref={remoteRef} className="remote" autoPlay playsInline style={{ display: conn === 'connected' && remoteVideo ? 'block' : 'none' }} data-testid="remote-video" />
          {conn === 'connected' && !remoteVideo && (
            <div className="audio-only"><Avatar name={peerName} size="lg" /><p>{t({ ar: 'مكالمة صوتية: الكاميرا متوقفة عند الطرف الآخر.', fr: 'Appel audio : la caméra de votre interlocuteur est coupée.' })}</p></div>
          )}
          {conn !== 'connected' && (
            <div className="stage-wait">
              {conn === 'ended' ? (
                <>
                  <div className="confirm-mark"><Icon name="check" size={32} /></div>
                  <h1>{t({ ar: 'انتهت الاستشارة', fr: 'Consultation terminée' })}</h1>
                  <p>{doctor ? t({ ar: 'اكتب ملاحظة الاستشارة والوصفة في ملف المريض.', fr: 'Rédigez la note et l’ordonnance dans le dossier du patient.' }) : t({ ar: 'ستجد الوصفة وملاحظات الطبيب في ملفك بمجرد أن يوقّعها.', fr: 'Vous retrouverez l’ordonnance et les notes du médecin dans votre dossier dès qu’il les aura signées.' })}</p>
                  {info && <LinkButton href={doctor ? `/doctor/patients/${info.appointment.patientId}` : '/record'} variant="yes">{doctor ? t({ ar: 'ملف المريض', fr: 'Dossier du patient' }) : t({ ar: 'افتح ملفي', fr: 'Ouvrir mon dossier' })}</LinkButton>}
                </>
              ) : (
                <>
                  <div className="ring"><Avatar name={peerName || '…'} size="lg" /></div>
                  <h1>{conn === 'reconnecting' ? t({ ar: 'انقطع الاتصال', fr: 'Connexion perdue' }) : doctor ? t({ ar: 'في انتظار المريض', fr: 'En attente du patient' }) : t({ ar: 'الطبيب سيقبلك بعد قليل', fr: 'Le médecin va vous faire entrer' })}</h1>
                  <p>{conn === 'reconnecting'
                    ? t({ ar: 'نعيد ربطك الآن، واستشارتك ما زالت مفتوحة. إذا بقيت جودة الفيديو ضعيفة، أوقف الكاميرا لتنتقل إلى مكالمة صوتية.', fr: 'Nous vous reconnectons : votre consultation reste ouverte. Si la vidéo reste instable, coupez la caméra pour passer en audio.' })
                    : doctor ? t({ ar: 'سيظهر المريض هنا عندما يفتح الاستشارة من مواعيده.', fr: 'Le patient apparaîtra ici dès qu’il ouvrira la consultation depuis ses rendez-vous.' })
                    : t({ ar: 'ابقَ في هذه الصفحة. تأكد من الصوت والصورة في المعاينة.', fr: 'Restez sur cette page. Vérifiez le son et l’image dans l’aperçu.' })}</p>
                </>
              )}
            </div>
          )}
          <video ref={selfRef} className="self" autoPlay playsInline muted hidden={!hasVideo || conn === 'ended'} style={{ opacity: cam ? 1 : .35 }} aria-label={t({ ar: 'صورتك', fr: 'Votre image' })} />
        </div>

        {showChat && (
          <aside className="chat" aria-label={t({ ar: 'المحادثة', fr: 'Messages' })}>
            <div className="chat-head"><Icon name="chat" size={18} />{t({ ar: 'المحادثة', fr: 'Messages' })}<small><Icon name="lock" size={14} />{t({ ar: 'مشفّرة', fr: 'Chiffrée' })}</small></div>
            <div className="chat-log" ref={logRef} aria-live="polite" data-testid="chat-log">
              {chat.length === 0 && <p className="small" style={{ color: 'var(--teal-200)' }}>{t({ ar: 'يمكنك كتابة سؤال أو إرسال قراءة ضغطك هنا. لا يستطيع إي-دكتور قراءة هذه الرسائل.', fr: 'Écrivez une question ou votre tension ici. E-Doctour ne peut pas lire ces messages.' })}</p>}
              {chat.map((m) => <div key={m.seq} className={`msg${m.mine ? ' mine' : ''}`} data-testid="msg">{m.text}<time>{time(m.at, lang)}</time></div>)}
            </div>
            {conn !== 'ended' && (
              <form className="chat-form" onSubmit={sendChat}>
                <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t({ ar: 'اكتب رسالة…', fr: 'Écrire un message…' })} name="chat" aria-label={t({ ar: 'رسالة', fr: 'Message' })} maxLength={2000} />
                <button className="icon-btn" type="submit" aria-label={t({ ar: 'إرسال', fr: 'Envoyer' })} disabled={!draft.trim()}><Icon name="send" /></button>
              </form>
            )}
          </aside>
        )}
      </div>

      <ErrorLine error={error} />
      {conn !== 'ended' && info && (
        <nav className="controls" aria-label={t({ ar: 'التحكم في المكالمة', fr: 'Commandes de l’appel' })}>
          <button type="button" className="ctl" aria-pressed={!mic} onClick={toggleMic} disabled={!st.current.local}><span className="disc"><Icon name={mic ? 'mic' : 'micOff'} /></span>{mic ? t({ ar: 'كتم الصوت', fr: 'Couper le micro' }) : t({ ar: 'تشغيل الصوت', fr: 'Activer le micro' })}</button>
          <button type="button" className="ctl" aria-pressed={!cam} onClick={toggleCam} disabled={!hasVideo}><span className="disc"><Icon name={cam ? 'video' : 'videoOff'} /></span>{cam ? t({ ar: 'صوت فقط', fr: 'Audio seul' }) : t({ ar: 'تشغيل الكاميرا', fr: 'Activer la caméra' })}</button>
          <button type="button" className="ctl" aria-pressed={showChat} onClick={() => setShowChat(!showChat)}><span className="disc"><Icon name="chat" /></span>{t({ ar: 'المحادثة', fr: 'Messages' })}</button>
          <button type="button" className="ctl hang" onClick={hangUp} data-testid="hang-up"><span className="disc"><Icon name="phoneOff" /></span>{doctor ? t({ ar: 'إنهاء الاستشارة', fr: 'Terminer' }) : t({ ar: 'مغادرة', fr: 'Quitter' })}</button>
        </nav>
      )}
      <p className="room-note">{t({ ar: 'الصورة والصوت يمرّان مباشرة بين الجهازين (WebRTC، مشفّران). لا تسجيل.', fr: 'Image et son passent directement entre les deux appareils (WebRTC, chiffrés). Aucun enregistrement.' })}</p>
    </div>
  );
}
