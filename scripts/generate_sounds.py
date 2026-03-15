from __future__ import annotations

import math
import os
import wave
from pathlib import Path


SAMPLE_RATE = 44100
MAX_AMPLITUDE = 32767


def clamp(value: float) -> int:
    return max(-MAX_AMPLITUDE, min(MAX_AMPLITUDE, int(value)))


def envelope(t: float, duration: float, attack: float, release: float) -> float:
    if t < attack:
        return t / max(attack, 1e-6)
    if t > duration - release:
        return max(0.0, (duration - t) / max(release, 1e-6))
    return 1.0


def synthesize(duration: float, sample_fn):
    total_frames = int(SAMPLE_RATE * duration)
    samples = []
    for index in range(total_frames):
        t = index / SAMPLE_RATE
        samples.append(clamp(sample_fn(t)))
    return samples


def write_wav(path: Path, samples):
    with wave.open(str(path), "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(SAMPLE_RATE)
        wav_file.writeframes(
            b"".join(int(sample).to_bytes(2, byteorder="little", signed=True) for sample in samples)
        )


def tap_sound():
    duration = 0.09

    def sample(t: float) -> float:
        env = envelope(t, duration, 0.004, 0.05)
        wave_a = math.sin(2 * math.pi * 720 * t)
        wave_b = 0.35 * math.sin(2 * math.pi * 1080 * t)
        return MAX_AMPLITUDE * 0.22 * env * (wave_a + wave_b)

    return synthesize(duration, sample)


def perfect_sound():
    duration = 0.16

    def sample(t: float) -> float:
        env = envelope(t, duration, 0.004, 0.07)
        if t < 0.07:
            frequency = 980
        else:
            frequency = 1320
        wave_a = math.sin(2 * math.pi * frequency * t)
        wave_b = 0.28 * math.sin(2 * math.pi * (frequency * 1.5) * t)
        return MAX_AMPLITUDE * 0.22 * env * (wave_a + wave_b)

    return synthesize(duration, sample)


def miss_sound():
    duration = 0.24

    def sample(t: float) -> float:
        env = envelope(t, duration, 0.005, 0.1)
        start_freq = 340
        end_freq = 160
        progress = t / duration
        frequency = start_freq + (end_freq - start_freq) * progress
        wave_a = math.sin(2 * math.pi * frequency * t)
        wave_b = 0.25 * math.sin(2 * math.pi * (frequency * 0.5) * t)
        return MAX_AMPLITUDE * 0.24 * env * (wave_a + wave_b)

    return synthesize(duration, sample)


def game_over_sound():
    duration = 0.55
    notes = [(0.00, 392), (0.16, 294), (0.32, 220)]

    def sample(t: float) -> float:
        env = envelope(t, duration, 0.005, 0.15)
        signal = 0.0
        for start, frequency in notes:
            if start <= t < start + 0.16:
                note_t = t - start
                note_env = envelope(note_t, 0.16, 0.003, 0.08)
                signal += note_env * math.sin(2 * math.pi * frequency * note_t)
        return MAX_AMPLITUDE * 0.22 * env * signal

    return synthesize(duration, sample)


def main():
    root = Path(__file__).resolve().parents[1]
    sounds_dir = root / "assets" / "sounds"
    os.makedirs(sounds_dir, exist_ok=True)
    write_wav(sounds_dir / "tap.wav", tap_sound())
    write_wav(sounds_dir / "perfect.wav", perfect_sound())
    write_wav(sounds_dir / "miss.wav", miss_sound())
    write_wav(sounds_dir / "game-over.wav", game_over_sound())


if __name__ == "__main__":
    main()
