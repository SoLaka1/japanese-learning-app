import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Volume2 } from "lucide-react";
import { AUDIO_BY_TEXT } from "./audio-assets";

// Pronunciation plays pre-recorded clips shipped with the app (see
// audio-assets.ts). The previous implementation used the device's
// speechSynthesis, which is silent on phones without a Japanese voice
// installed — tapping 听发音 did nothing there.

interface AudioPlayer {
  /** Text currently playing, or null. */
  playingText: string | null;
  /** Play the clip for `text`; tapping the playing clip again stops it. */
  play: (text: string) => void;
}

const AudioContext = createContext<AudioPlayer>({
  playingText: null,
  play: () => {},
});

export function AudioProvider({
  onError,
  children,
}: {
  onError: (message: string) => void;
  children: ReactNode;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playTokenRef = useRef(0);
  const [playingText, setPlayingText] = useState<string | null>(null);

  const play = useCallback(
    (text: string) => {
      const audio = audioRef.current;
      if (!audio) return;
      // A newer tap supersedes an in-flight play() promise; its rejection
      // (interrupted by pause/src change) must not surface as an error.
      const token = ++playTokenRef.current;
      if (playingText === text && !audio.paused) {
        audio.pause();
        setPlayingText(null);
        return;
      }
      const src = AUDIO_BY_TEXT[text];
      if (!src) {
        onError("这条发音音频缺失，换个词试试。");
        return;
      }
      audio.pause();
      audio.src = src;
      audio.currentTime = 0;
      setPlayingText(text);
      audio.play().catch(() => {
        if (playTokenRef.current !== token) return;
        setPlayingText(null);
        onError("发音播放失败，请再点一次。");
      });
    },
    [onError, playingText],
  );

  return (
    <AudioContext.Provider value={{ playingText, play }}>
      {children}
      {/* One shared player: only one clip plays at a time, nothing
          downloads until the user taps a pronunciation button. */}
      <audio
        ref={audioRef}
        preload="none"
        onEnded={() => setPlayingText(null)}
        onError={() => setPlayingText(null)}
      />
    </AudioContext.Provider>
  );
}

export function SpeakButton({
  text,
  label,
  ariaLabel,
  className,
  iconSize = 20,
}: {
  /** Japanese text whose pre-recorded clip should play. */
  text: string;
  /** Visible label next to the speaker icon; omit for icon-only. */
  label?: string;
  ariaLabel: string;
  className: string;
  iconSize?: number;
}) {
  const { playingText, play } = useContext(AudioContext);
  const playing = playingText === text;
  return (
    <button
      type="button"
      onClick={() => play(text)}
      aria-label={playing ? `${ariaLabel}（播放中，再点停止）` : ariaLabel}
      aria-pressed={playing}
      className={className}
    >
      <Volume2
        size={iconSize}
        aria-hidden
        className={playing ? "animate-pulse" : undefined}
      />
      {label !== undefined && (playing ? "播放中…" : label)}
    </button>
  );
}
