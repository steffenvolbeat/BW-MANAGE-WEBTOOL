"use client";

import { useState, useRef, useEffect, useCallback, useSyncExternalStore, Suspense, type ChangeEvent, type KeyboardEvent } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import {
  AdjustmentsHorizontalIcon, ArrowPathIcon, ArrowUpTrayIcon, CheckIcon, ChevronDownIcon,
  CubeIcon, MicrophoneIcon, PaperAirplaneIcon, SpeakerWaveIcon, SpeakerXMarkIcon,
  StopIcon, TrashIcon, UserCircleIcon,
} from "@heroicons/react/24/outline";
import type { AvatarEmotion, AvatarVariant } from "./AvatarScene";
import styles from "./AvatarChat.module.css";
import { validPhonemes, type SpeechPlayback, type TimedSpeechResponse } from "@/lib/avatar/lipSync";
import PhotorealAvatar, { type PortraitAnimationStatus } from "./PhotorealAvatar";
import ComicAvatar from "./ComicAvatar";
import type { GestureState } from "@/lib/avatar/gestureMotion";

const AvatarScene = dynamic(() => import("./AvatarScene"), { ssr: false });
const AVATAR_URL_KEY = "ava_rpm_avatar_url";
const CUSTOM_GLB_KEY = "ava_custom_glb_name";
const AVATAR_SOURCE_KEY = "ava_studio_appearance_v3";
const SETTINGS_EVENT = "ava-avatar-settings";
const ICON_SIZE = { width: 18, height: 18, flexShrink: 0 } as const;
const memorySettings = new Map<string, string | null>();
type Language = "de" | "en";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

interface RecognitionResult {
  isFinal: boolean;
  readonly [index: number]: { transcript: string };
}

interface BrowserRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechWindow = {
  SpeechRecognition?: new () => BrowserRecognition;
  webkitSpeechRecognition?: new () => BrowserRecognition;
};

const QUICK_ACTIONS: Record<Language, { label: string; prompt: string }[]> = {
  de: [
    { label: "Motivation finden", prompt: "Ich bin gerade frustriert von der Jobsuche. Wie bleibe ich motiviert?" },
    { label: "Interview vorbereiten", prompt: "Was sind die wichtigsten Tipps für ein erfolgreiches Vorstellungsgespräch?" },
    { label: "Gehalt verhandeln", prompt: "Wie verhandele ich professionell mein Wunschgehalt?" },
    { label: "Lebenslauf verbessern", prompt: "Welche häufigen Fehler sollte ich in meinem Lebenslauf vermeiden?" },
    { label: "Netzwerk aufbauen", prompt: "Wie baue ich effektiv mein berufliches Netzwerk auf?" },
    { label: "Mit Absagen umgehen", prompt: "Ich habe eine Absage bekommen. Wie gehe ich damit um?" },
  ],
  en: [
    { label: "Find motivation", prompt: "I'm feeling frustrated with my job search. How do I stay motivated?" },
    { label: "Prepare an interview", prompt: "What are the most important tips for a successful job interview?" },
    { label: "Negotiate a salary", prompt: "How do I professionally negotiate my target salary?" },
    { label: "Improve my resume", prompt: "What common mistakes should I avoid in my resume?" },
    { label: "Build my network", prompt: "How do I effectively build my professional network?" },
    { label: "Handle rejection", prompt: "I just received a rejection. How do I handle it constructively?" },
  ],
};

function greeting(language: Language): Message {
  return {
    id: "init", role: "assistant", timestamp: new Date(),
    content: language === "de"
      ? "Hallo, ich bin AVA. Lass uns deinen nächsten beruflichen Schritt klarer machen. Was beschäftigt dich heute?"
      : "Hi, I'm AVA. Let's bring some clarity to your next career step. What's on your mind today?",
  };
}

function readSetting(key: string) {
  if (memorySettings.has(key)) return memorySettings.get(key) ?? null;
  try { return window.localStorage.getItem(key); }
  catch { return null; }
}

function writeSetting(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    memorySettings.delete(key);
  } catch { memorySettings.set(key, value); }
  window.dispatchEvent(new Event(SETTINGS_EVENT));
}

function subscribeSettings(onChange: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null) memorySettings.clear();
    else memorySettings.delete(event.key);
    onChange();
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(SETTINGS_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(SETTINGS_EVENT, onChange);
  };
}

function useAvatarSetting(key: string) {
  return useSyncExternalStore(subscribeSettings, () => readSetting(key), () => null);
}

export default function AvatarChat() {
  const [messages, setMessages] = useState<Message[]>(() => [greeting("de")]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPreparingAudio, setIsPreparingAudio] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [language, setLanguage] = useState<Language>("de");
  const [emotion, setEmotion] = useState<AvatarEmotion>("greeting");
  const speechPlaybackRef = useRef<SpeechPlayback | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [customGlbUrl, setCustomGlbUrl] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [portraitStatus, setPortraitStatus] = useState<PortraitAnimationStatus>("loading");
  const [portraitGeneration, setPortraitGeneration] = useState(0);
  const avatarUrl = useAvatarSetting(AVATAR_URL_KEY);
  const storedGlbName = useAvatarSetting(CUSTOM_GLB_KEY);
  const storedSource = useAvatarSetting(AVATAR_SOURCE_KEY);
  const customGlbName = uploadedName ?? storedGlbName;
  // Older saved provider URLs remain selectable; the locally bundled portrait is reliable by default.
  const source = storedSource ?? "comic";
  const isComicAvatar = source === "comic";
  const isPhotorealAvatar = source === "real";
  const avatarVariant: AvatarVariant = source === "noah" || source === "mira" ? source : "ava";
  const isCustomAvatar = source === "custom" && Boolean(customGlbUrl);
  const isPersonalAvatar = source === "personal" && Boolean(avatarUrl);
  const customGlbObjectUrlRef = useRef<string | null>(null);
  const glbFileInputRef = useRef<HTMLInputElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<BrowserRecognition | null>(null);
  const playbackCleanupRef = useRef<(() => void) | null>(null);
  const playbackGenerationRef = useRef(0);
  const chatAbortRef = useRef<AbortController | null>(null);
  const chatGenerationRef = useRef(0);
  const replyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mutedRef = useRef(false);

  const releasePlayback = useCallback(() => {
    speechPlaybackRef.current = null;
    playbackGenerationRef.current += 1;
    playbackCleanupRef.current?.();
    playbackCleanupRef.current = null;
    if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
    replyTimerRef.current = null;
  }, []);

  const stopSpeaking = useCallback(() => {
    releasePlayback();
    setIsSpeaking(false);
    setIsPreparingAudio(false);
  }, [releasePlayback]);

  const stopListening = useCallback(() => {
    const recognition = recognitionRef.current;
    if (recognition) {
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      recognition.abort();
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => setEmotion("happy"), 1800);
    return () => clearTimeout(timeout);
  }, []);

  useEffect(() => {
    const container = messagesRef.current;
    container?.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
  }, [messages, isLoading]);

  useEffect(() => () => {
    releasePlayback();
    chatGenerationRef.current += 1;
    chatAbortRef.current?.abort();
    const recognition = recognitionRef.current;
    if (recognition) {
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      recognition.abort();
    }
    if (customGlbObjectUrlRef.current) URL.revokeObjectURL(customGlbObjectUrlRef.current);
  }, [releasePlayback]);

  const handleAvatarReset = useCallback(() => {
    writeSetting(AVATAR_URL_KEY, null);
    if (source === "personal") writeSetting(AVATAR_SOURCE_KEY, "comic");
  }, [source]);

  const handleGlbFileChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!/\.glb$/i.test(file.name)) {
      setVoiceNotice(language === "de" ? "Bitte wähle eine GLB-Datei mit eingebetteten Texturen." : "Choose a GLB file with embedded textures.");
      return;
    }
    if (customGlbObjectUrlRef.current) URL.revokeObjectURL(customGlbObjectUrlRef.current);
    const url = URL.createObjectURL(file);
    customGlbObjectUrlRef.current = url;
    setCustomGlbUrl(url);
    setUploadedName(file.name);
    setVoiceNotice(null);
    writeSetting(CUSTOM_GLB_KEY, file.name);
    writeSetting(AVATAR_SOURCE_KEY, "custom");
  }, [language]);

  const handleGlbReset = useCallback(() => {
    if (customGlbObjectUrlRef.current) URL.revokeObjectURL(customGlbObjectUrlRef.current);
    customGlbObjectUrlRef.current = null;
    setCustomGlbUrl(null);
    setUploadedName(null);
    writeSetting(CUSTOM_GLB_KEY, null);
    if (source === "custom") writeSetting(AVATAR_SOURCE_KEY, "comic");
  }, [source]);

  const speak = useCallback(async (text: string) => {
    if (mutedRef.current) return;
    stopListening();
    stopSpeaking();
    setVoiceNotice(null);
    setIsPreparingAudio(true);
    const generation = playbackGenerationRef.current;
    const controller = new AbortController();
    let cleanupAudio: (() => void) | null = null;
    let utterance: SpeechSynthesisUtterance | null = null;
    let browserStarted = false;
    const isCurrent = () => generation === playbackGenerationRef.current;

    playbackCleanupRef.current = () => {
      controller.abort();
      cleanupAudio?.();
      cleanupAudio = null;
      if (utterance) {
        utterance.onstart = null;
        utterance.onend = null;
        utterance.onerror = null;
        window.speechSynthesis?.cancel();
      }
    };

    const finish = () => { if (isCurrent()) stopSpeaking(); };
    const playBrowserVoice = () => {
      if (!isCurrent() || browserStarted) return;
      browserStarted = true;
      cleanupAudio?.();
      cleanupAudio = null;
      if (!("speechSynthesis" in window)) {
        finish();
        setVoiceNotice(language === "de" ? "Dieser Browser unterstützt keine Sprachausgabe." : "This browser does not support speech playback.");
        return;
      }
      window.speechSynthesis.cancel();
      const localVoice = window.speechSynthesis.getVoices().find(voice => voice.localService === true && voice.lang.startsWith(language));
      if (!localVoice) {
        finish();
        setVoiceNotice(language === "de"
          ? "Die lokale Sprachausgabe ist gerade nicht verfügbar. Du kannst das Gespräch schriftlich fortsetzen."
          : "Local speech is currently unavailable. You can continue the conversation in writing.");
        return;
      }
      utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language === "de" ? "de-DE" : "en-US";
      utterance.rate = 1;
      utterance.pitch = 1;
      utterance.voice = localVoice;
      utterance.onstart = () => {
        if (!isCurrent()) return;
        speechPlaybackRef.current = null;
        setVoiceNotice(language === "de"
          ? "Die Browserstimme liefert keine Laut-Zeitmarken. Die Lippensteuerung bleibt für diese Ausgabe aus."
          : "The browser voice provides no phoneme timings. Lip animation is disabled for this playback.");
        setIsPreparingAudio(false);
        setIsSpeaking(true);
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      window.speechSynthesis.speak(utterance);
    };

    try {
      const response = await fetch("/api/ai/avatar/tts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.replace(/\bAVA\b/g, "Ava"), language, format: "visemes" }), signal: controller.signal,
      });
      if (!isCurrent()) return;
      if (!response.ok) { playBrowserVoice(); return; }
      const contentType = response.headers.get("Content-Type") ?? "";
      let payload: TimedSpeechResponse | null = null;
      let blob: Blob;
      if (contentType.includes("json")) {
        payload = await response.json() as TimedSpeechResponse;
        if (!isCurrent()) return;
        if (payload.useBrowserTTS || !payload.audioBase64) { playBrowserVoice(); return; }
        if (payload.audioBase64.length > 24_000_000 || !/^audio\/(wav|wave|x-wav|mpeg|mp3)$/.test(payload.mimeType ?? "")) throw new Error("Invalid speech audio");
        const decoded = atob(payload.audioBase64);
        const bytes = new Uint8Array(decoded.length);
        for (let index = 0; index < decoded.length; index++) bytes[index] = decoded.charCodeAt(index);
        blob = new Blob([bytes], { type: payload.mimeType });
      } else if (contentType.includes("audio")) blob = await response.blob();
      else { playBrowserVoice(); return; }
      if (!isCurrent()) return;
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      const phonemes = validPhonemes(payload?.phonemes) ? payload.phonemes : null;
      cleanupAudio = () => {
        speechPlaybackRef.current = null;
        audio.onplaying = null;
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.removeAttribute("src");
        URL.revokeObjectURL(url);
      };
      if (!isCurrent()) return;
      audio.onplaying = () => {
        if (!isCurrent()) return;
        speechPlaybackRef.current = phonemes?.length ? { phonemes, currentTime: () => audio.currentTime } : null;
        if (!phonemes?.length) setVoiceNotice(language === "de"
          ? "Für diese Sprachausgabe fehlen Laut-Zeitmarken. Die Lippensteuerung bleibt aus."
          : "This audio has no phoneme timings. Lip animation is disabled.");
        setIsPreparingAudio(false);
        setIsSpeaking(true);
      };
      audio.onended = finish;
      audio.onerror = playBrowserVoice;
      await audio.play();
    } catch { if (isCurrent()) playBrowserVoice(); }
  }, [language, stopListening, stopSpeaking]);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || isLoading || chatAbortRef.current) return;
    stopSpeaking();
    const userMessage: Message = { id: crypto.randomUUID(), role: "user", content: text.trim(), timestamp: new Date() };
    setMessages(previous => [...previous, userMessage]);
    setInput("");
    setIsLoading(true);
    setEmotion("thinking");
    const controller = new AbortController();
    chatAbortRef.current = controller;
    const generation = ++chatGenerationRef.current;
    try {
      const response = await fetch("/api/ai/avatar/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [...messages, userMessage].map(({ role, content }) => ({ role, content })), language }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Chat request failed");
      const data = await response.json();
      if (generation !== chatGenerationRef.current) return;
      const reply = typeof data.reply === "string" ? data.reply : (language === "de" ? "Ich konnte gerade nicht antworten. Bitte versuche es erneut." : "I couldn't respond right now. Please try again.");
      setMessages(previous => [...previous, { id: crypto.randomUUID(), role: "assistant", content: reply, timestamp: new Date() }]);
      setEmotion("happy");
      if (!mutedRef.current) replyTimerRef.current = setTimeout(() => { void speak(reply); }, 250);
    } catch {
      if (controller.signal.aborted || generation !== chatGenerationRef.current) return;
      setMessages(previous => [...previous, {
        id: crypto.randomUUID(), role: "assistant", timestamp: new Date(),
        content: language === "de" ? "Die Verbindung zu AVA wurde unterbrochen. Bitte versuche es erneut." : "The connection to AVA was interrupted. Please try again.",
      }]);
      setEmotion("neutral");
    } finally {
      if (generation === chatGenerationRef.current) { setIsLoading(false); chatAbortRef.current = null; }
    }
  }, [isLoading, language, messages, speak, stopSpeaking]);

  const toggleListening = useCallback(() => {
    if (isListening) { recognitionRef.current?.stop(); setIsListening(false); return; }
    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceNotice(language === "de" ? "Spracheingabe ist in diesem Browser nicht verfügbar. Du kannst AVA eine Nachricht schreiben." : "Voice input is unavailable in this browser. You can type a message to AVA.");
      inputRef.current?.focus();
      return;
    }
    stopSpeaking();
    stopListening();
    setVoiceNotice(null);
    const recognition = new Recognition();
    recognition.lang = language === "de" ? "de-DE" : "en-US";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.onresult = event => {
      const results = Array.from(event.results);
      const transcript = results.map(result => result[0].transcript).join("");
      setInput(transcript);
      if (results[results.length - 1]?.isFinal) void sendMessage(transcript);
    };
    recognition.onend = () => { recognitionRef.current = null; setIsListening(false); };
    recognition.onerror = event => {
      recognitionRef.current = null;
      setIsListening(false);
      setVoiceNotice(language === "de"
        ? (event.error === "not-allowed" ? "Bitte erlaube den Mikrofonzugriff im Browser, um mit AVA zu sprechen." : "Die Spracheingabe wurde unterbrochen. Bitte versuche es erneut.")
        : (event.error === "not-allowed" ? "Allow microphone access in your browser to speak with AVA." : "Voice input was interrupted. Please try again."));
    };
    recognitionRef.current = recognition;
    try { recognition.start(); setIsListening(true); }
    catch { recognitionRef.current = null; setIsListening(false); setVoiceNotice(language === "de" ? "Das Mikrofon konnte nicht gestartet werden." : "The microphone could not be started."); }
  }, [isListening, language, sendMessage, stopListening, stopSpeaking]);

  const resetConversation = useCallback((nextLanguage: Language = language) => {
    stopSpeaking();
    stopListening();
    chatGenerationRef.current += 1;
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsLoading(false);
    setInput("");
    setVoiceNotice(null);
    setMessages([greeting(nextLanguage)]);
    setEmotion("happy");
  }, [language, stopListening, stopSpeaking]);

  const changeLanguage = (nextLanguage: Language) => {
    if (nextLanguage === language) return;
    setLanguage(nextLanguage);
    resetConversation(nextLanguage);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendMessage(input);
    }
  };

  const status = isListening ? (language === "de" ? "AVA hört zu" : "AVA is listening")
    : isLoading ? (language === "de" ? "AVA denkt nach" : "AVA is thinking")
    : isPreparingAudio ? (language === "de" ? "Stimme wird vorbereitet" : "Preparing voice")
    : isSpeaking ? (language === "de" ? "AVA spricht" : "AVA is speaking")
    : (language === "de" ? "Bereit für dein Gespräch" : "Ready for your conversation");
  const activeAvatarName = isComicAvatar ? "AVA Comic" : isPhotorealAvatar ? "AVA Original" : isCustomAvatar ? customGlbName : isPersonalAvatar ? (language === "de" ? "Dein Avatar" : "Your avatar") : avatarVariant === "noah" ? "Noah" : avatarVariant === "mira" ? "Mira" : "AVA 3D";
  const gestureState: GestureState = isListening ? "listening" : isLoading || isPreparingAudio ? "thinking" : isSpeaking ? "speaking" : messages.length === 1 ? "greeting" : "idle";
  const audioLabel = isMuted ? (language === "de" ? "Stimme einschalten" : "Enable voice") : (language === "de" ? "Stimme ausschalten" : "Mute voice");
  const micLabel = isListening ? (language === "de" ? "Aufnahme stoppen" : "Stop recording") : (language === "de" ? "Mit AVA sprechen" : "Speak with AVA");
  const isFirstMessage = messages.length <= 1;

  return (
    <div className={styles.studioContainer}>
    <div className={styles.studio}>
      <section className={styles.stage} data-avatar-style={isComicAvatar ? "comic" : "portrait"} aria-label={language === "de" ? "Interaktiver Avatar" : "Interactive avatar"}>
        <div className={styles.stageAura} aria-hidden="true" />
        <div className={styles.stageHeader}>
          <span className={styles.wordmark}>AVA<span>STUDIO</span></span>
          <div className={styles.stageStatus} role="status"><span className={styles.statusDot} data-active={isSpeaking || isLoading || isListening || isPreparingAudio} /><span>{status}</span></div>
        </div>
        <div className={styles.scene}>
          <Suspense fallback={<div className={styles.sceneLoading} role="status"><span className={styles.loadingRing} /><span>{language === "de" ? "Dein Avatar wird vorbereitet…" : "Preparing your avatar…"}</span></div>}>
            {isComicAvatar
              ? <ComicAvatar key={portraitGeneration} state={gestureState} greetingKey={messages[0]?.timestamp.getTime()} speechPlayback={speechPlaybackRef} language={language} onAnimationStatusChange={setPortraitStatus} />
              : isPhotorealAvatar
              ? <PhotorealAvatar key={portraitGeneration} isSpeaking={isSpeaking} speechPlayback={speechPlaybackRef} language={language} onAnimationStatusChange={setPortraitStatus} />
              : <AvatarScene isSpeaking={isSpeaking} emotion={emotion} speechPlayback={speechPlaybackRef} language={language} className={styles.sceneCanvas} avatarVariant={avatarVariant} avatarUrl={isPersonalAvatar ? avatarUrl ?? undefined : undefined} customGlbUrl={isCustomAvatar ? customGlbUrl ?? undefined : undefined} />}
          </Suspense>
        </div>
        <div className={styles.stageFooter}>
          {!isComicAvatar && <div className={styles.stageCaption}><p>{language === "de" ? "Dein nächster Schritt." : "Your next step."}</p><h2>{language === "de" ? "Beginnt mit dir." : "Starts with you."}</h2></div>}
          <div className={styles.stageControls}>
            <details className={styles.settings}>
              <summary className={styles.settingsToggle}><AdjustmentsHorizontalIcon style={ICON_SIZE} aria-hidden="true" /><span>{language === "de" ? "Avatar & Stimme" : "Avatar & voice"}</span><ChevronDownIcon style={{ ...ICON_SIZE, width: 14, height: 14 }} className={styles.settingsChevron} aria-hidden="true" /></summary>
              <div className={styles.settingsBody}>
                <div className={styles.settingsHeading}><span>{language === "de" ? "Dein Gegenüber" : "Choose your avatar"}</span><span>{activeAvatarName}</span></div>
                <button type="button" className={styles.originalAvatar} aria-pressed={isComicAvatar} onClick={() => { if (!isComicAvatar) { setPortraitStatus("loading"); writeSetting(AVATAR_SOURCE_KEY, "comic"); } }}>
                  <Image src="/avatars/ava-comic/preview.webp" alt="" width={64} height={84} /><span><strong>AVA Comic</strong><small>{language === "de" ? "Dein Stil · bewegliche Arme und Hände" : "Your style · articulated arms and hands"}</small></span>{isComicAvatar && <CheckIcon style={{ width: 16, height: 16, flexShrink: 0 }} aria-hidden="true" />}
                </button>
                <button type="button" className={styles.originalAvatar} aria-pressed={isPhotorealAvatar} onClick={() => writeSetting(AVATAR_SOURCE_KEY, "real")}>
                  <Image src="/avatars/ava-real.webp" alt="" width={64} height={84} /><span><strong>AVA Original</strong><small>{language === "de" ? "Neu entworfen · fotorealistisches Portrait" : "Original identity · photorealistic portrait"}</small></span>{isPhotorealAvatar && <CheckIcon style={{ width: 16, height: 16, flexShrink: 0 }} aria-hidden="true" />}
                </button>
                <p className={styles.languageHint}>{language === "de" ? "Weitere 3D-Darstellungen" : "Additional 3D appearances"}</p>
                <div className={styles.avatarChoices} role="group" aria-label={language === "de" ? "Avatar auswählen" : "Choose an avatar"}>
                  {(["ava", "noah", "mira"] as const).map(variant => {
                    const selected = !isComicAvatar && !isPhotorealAvatar && !isCustomAvatar && !isPersonalAvatar && avatarVariant === variant;
                    return <button type="button" key={variant} className={styles.avatarChoice} aria-pressed={selected} onClick={() => writeSetting(AVATAR_SOURCE_KEY, variant)}><Image src={`/avatars/${variant}.webp`} alt="" width={152} height={168} className={styles.avatarPortrait} /><span>{variant === "ava" ? "AVA" : variant === "noah" ? "Noah" : "Mira"}</span>{selected && <CheckIcon style={{ width: 14, height: 14, flexShrink: 0 }} aria-hidden="true" />}</button>;
                  })}
                </div>
                <div className={styles.modelActions}>
                  {avatarUrl && <div className={styles.savedModel}><button type="button" onClick={() => writeSetting(AVATAR_SOURCE_KEY, "personal")} aria-pressed={isPersonalAvatar}><UserCircleIcon style={ICON_SIZE} aria-hidden="true" /><span>{language === "de" ? "Gespeicherter Avatar" : "Saved avatar"}</span>{isPersonalAvatar && <CheckIcon style={ICON_SIZE} aria-hidden="true" />}</button><button type="button" className={styles.removeModel} onClick={handleAvatarReset} aria-label={language === "de" ? "Gespeicherten Avatar entfernen" : "Remove saved avatar"}><TrashIcon style={{ ...ICON_SIZE, width: 15, height: 15 }} aria-hidden="true" /></button></div>}
                  <button type="button" onClick={() => glbFileInputRef.current?.click()}><ArrowUpTrayIcon style={ICON_SIZE} aria-hidden="true" /><span>{language === "de" ? "Eigenes 3D-Modell hochladen" : "Upload a 3D model"}</span><span className={styles.fileFormat}>GLB</span></button>
                  {customGlbName && <div className={styles.savedModel}><button type="button" onClick={() => customGlbUrl ? writeSetting(AVATAR_SOURCE_KEY, "custom") : glbFileInputRef.current?.click()} title={customGlbName} aria-pressed={isCustomAvatar}><CubeIcon style={{ ...ICON_SIZE, width: 15, height: 15 }} aria-hidden="true" /><span>{customGlbUrl ? customGlbName : (language === "de" ? "Datei erneut auswählen" : "Choose your file again")}</span>{isCustomAvatar && <CheckIcon style={{ ...ICON_SIZE, width: 14, height: 14 }} aria-hidden="true" />}</button><button type="button" className={styles.removeModel} onClick={handleGlbReset} aria-label={language === "de" ? "Eigenes Modell entfernen" : "Remove uploaded model"}><TrashIcon style={{ ...ICON_SIZE, width: 15, height: 15 }} aria-hidden="true" /></button></div>}
                </div>
                <div className={styles.languageSetting}><span>{language === "de" ? "Gesprächssprache" : "Conversation language"}</span><div role="group" aria-label={language === "de" ? "Gesprächssprache" : "Conversation language"}><button type="button" aria-pressed={language === "de"} onClick={() => changeLanguage("de")}>DE</button><button type="button" aria-pressed={language === "en"} onClick={() => changeLanguage("en")}>EN</button></div></div>
                <p className={styles.languageHint}>{language === "de" ? "Ein Sprachwechsel beginnt ein neues Gespräch." : "Changing language starts a new conversation."}</p>
                <p className={styles.attribution}>
                  {language === "de" ? "Avatar-Modelle: " : "Avatar models: "}<a href="https://vtubeme.com/free-vrm-avatars" target="_blank" rel="noopener noreferrer">VTubeMe</a>
                  {" · "}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>
                </p>
              </div>
            </details>
            <button type="button" className={styles.stageIconButton} aria-label={audioLabel} title={audioLabel} aria-pressed={!isMuted} onClick={() => { stopSpeaking(); mutedRef.current = !isMuted; setIsMuted(value => !value); }}>{isMuted ? <SpeakerXMarkIcon style={ICON_SIZE} aria-hidden="true" /> : <SpeakerWaveIcon style={ICON_SIZE} aria-hidden="true" />}</button>
            {(isSpeaking || isPreparingAudio) && <button type="button" className={styles.stageIconButton} onClick={stopSpeaking} aria-label={language === "de" ? "Sprachausgabe stoppen" : "Stop voice playback"} title={language === "de" ? "Sprachausgabe stoppen" : "Stop voice playback"}><StopIcon style={ICON_SIZE} aria-hidden="true" /></button>}
          </div>
        </div>
        <input ref={glbFileInputRef} type="file" accept=".glb" className={styles.hiddenInput} onChange={handleGlbFileChange} aria-label={language === "de" ? "GLB-Modell auswählen" : "Choose GLB model"} />
      </section>

      <section className={styles.chatPanel} aria-label={language === "de" ? "Gespräch mit AVA" : "Conversation with AVA"}>
        <header className={styles.chatHeader}>
          <div><p className={styles.eyebrow}>{language === "de" ? "RAUM FÜR DEINE ZUKUNFT" : "A SPACE FOR YOUR FUTURE"}</p><h2>{language === "de" ? "Was bewegt dich?" : "What's on your mind?"}</h2><p className={styles.chatSubtitle}>{language === "de" ? "Neue Perspektiven. Konkrete nächste Schritte." : "Fresh perspectives. Clear next steps."}</p></div>
          <button type="button" className={styles.resetButton} onClick={() => resetConversation()} aria-label={language === "de" ? "Neues Gespräch beginnen" : "Start a new conversation"} title={language === "de" ? "Neues Gespräch" : "New conversation"}><ArrowPathIcon style={ICON_SIZE} aria-hidden="true" /></button>
        </header>
        <div className={styles.messages} ref={messagesRef} role="log" aria-live="polite" aria-relevant="additions" aria-label={language === "de" ? "Nachrichten" : "Messages"}>
          {messages.map(message => <article key={message.id} className={`${styles.message} ${message.role === "user" ? styles.userMessage : styles.assistantMessage}`}>
            <div className={styles.messageMeta}><span>{message.role === "assistant" ? "AVA" : language === "de" ? "DU" : "YOU"}</span>{message.id !== "init" && <time dateTime={message.timestamp.toISOString()}>{message.timestamp.toLocaleTimeString(language === "de" ? "de-DE" : "en-US", { hour: "2-digit", minute: "2-digit" })}</time>}</div>
            <div className={styles.messageContent}><p>{message.content}</p>{message.role === "assistant" && !isMuted && <button type="button" className={styles.readButton} onClick={() => { void speak(message.content); }} aria-label={language === "de" ? "Nachricht vorlesen" : "Read message aloud"} title={language === "de" ? "Vorlesen" : "Read aloud"}><SpeakerWaveIcon style={{ ...ICON_SIZE, width: 15, height: 15 }} aria-hidden="true" /></button>}</div>
          </article>)}
          {isFirstMessage && !isLoading && <div className={styles.suggestions}><p>{language === "de" ? "Womit möchtest du beginnen?" : "Where would you like to start?"}</p><div>{QUICK_ACTIONS[language].map(action => <button type="button" key={action.label} onClick={() => { void sendMessage(action.prompt); }} disabled={isLoading || isListening}>{action.label}<span aria-hidden="true">↗</span></button>)}</div></div>}
          {isLoading && <div className={styles.thinking} role="status"><span className={styles.thinkingDots} aria-hidden="true"><i /><i /><i /></span><span>{language === "de" ? "AVA denkt nach…" : "AVA is thinking…"}</span></div>}
        </div>
        {!isFirstMessage && <div className={styles.followupTopics} aria-label={language === "de" ? "Gesprächsthemen" : "Conversation topics"}>{QUICK_ACTIONS[language].map(action => <button type="button" key={action.label} disabled={isLoading || isListening} onClick={() => { void sendMessage(action.prompt); }}>{action.label}</button>)}</div>}
        <div className={styles.composerArea}>
          {(isPhotorealAvatar || isComicAvatar) && portraitStatus !== "ready" && <p className={styles.voiceNotice}>{portraitStatus === "loading"
            ? (language === "de" ? (isComicAvatar ? "Die Figur und ihre Gesichtsanimation werden vorbereitet." : "Die lokale Gesichtsanimation wird geladen; bis dahin bleibt das Portrait statisch.") : (isComicAvatar ? "Preparing the character and facial animation." : "Local facial animation is loading; the portrait stays still until it is available."))
            : (language === "de" ? (isComicAvatar ? "Die Avataranimation konnte nicht vollständig geladen werden." : "Die Gesichtsanimation konnte nicht geladen werden. Das Portrait bleibt statisch.") : (isComicAvatar ? "The avatar animation could not be loaded completely." : "Facial animation could not be loaded. The portrait remains still."))}
            {portraitStatus === "unavailable" && <> {" "}<button type="button" onClick={() => { setPortraitStatus("loading"); setPortraitGeneration(value => value + 1); }} className={styles.retryPortrait}>{language === "de" ? "Erneut versuchen" : "Try again"}</button></>}
          </p>}
          {voiceNotice && <p className={styles.voiceNotice} role="status">{voiceNotice}</p>}
          <form className={styles.composer} onSubmit={event => { event.preventDefault(); void sendMessage(input); }}>
            <button type="button" className={styles.micButton} data-listening={isListening} onClick={toggleListening} disabled={isLoading} aria-label={micLabel} title={micLabel} aria-pressed={isListening}>{isListening ? <StopIcon style={{ ...ICON_SIZE, width: 20, height: 20 }} aria-hidden="true" /> : <MicrophoneIcon style={{ ...ICON_SIZE, width: 20, height: 20 }} aria-hidden="true" />}</button>
            <textarea ref={inputRef} rows={2} value={input} onChange={event => setInput(event.target.value)} onKeyDown={handleKeyDown} placeholder={isListening ? (language === "de" ? "Ich höre dir zu…" : "I'm listening…") : (language === "de" ? "Erzähl mir, was dich beschäftigt…" : "Tell me what's on your mind…")} aria-label={language === "de" ? "Deine Nachricht an AVA" : "Your message to AVA"} disabled={isLoading || isListening} />
            <button type="submit" className={styles.sendButton} disabled={!input.trim() || isLoading || isListening} aria-label={language === "de" ? "Nachricht senden" : "Send message"} title={language === "de" ? "Nachricht senden" : "Send message"}><PaperAirplaneIcon style={{ ...ICON_SIZE, width: 19, height: 19 }} aria-hidden="true" /></button>
          </form>
          <div className={styles.composerHint}><span>{isListening ? (language === "de" ? "Mikrofon aktiv. Sprich jetzt." : "Microphone active. Speak now.") : (language === "de" ? "Enter zum Senden · Shift + Enter für eine neue Zeile" : "Enter to send · Shift + Enter for a new line")}</span><span>{language.toUpperCase()}<span className={styles.hintDivider}>/</span>{isMuted ? (language === "de" ? "Stimme aus" : "Voice off") : (language === "de" ? "Stimme an" : "Voice on")}</span></div>
        </div>
      </section>
    </div>
    </div>
  );
}
