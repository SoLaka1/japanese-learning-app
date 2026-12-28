// Pre-recorded Japanese pronunciation audio, one clip per unique word
// reading, word example sentence, and grammar example sentence
// (3307 clips in the original app), mapped by exact text.
//
// The MP3 files themselves are NOT committed to this repository (binary
// files, ~32 MB). This placeholder keeps the app runnable without audio:
// tapping a pronunciation button shows a "missing audio" notice instead of
// crashing. Run `npm run generate-audio` (see scripts/generate-audio.mjs
// and the README) to synthesize every clip into client/src/assets/audio/
// and regenerate this file with the full text -> clip map.
export const AUDIO_BY_TEXT: Record<string, string> = {};
