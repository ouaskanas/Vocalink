import { useEffect } from 'react';

// Two short beeps every two seconds. Browsers stay silent until the person has clicked on the page once.
export function useRingtone(active) {
  useEffect(() => {
    if (!active) return;
    const audio = new AudioContext();
    const beep = () => {
      for (const delay of [0, 0.3]) {
        const start = audio.currentTime + delay;
        const oscillator = audio.createOscillator();
        const volume = audio.createGain();
        oscillator.frequency.value = 660;
        volume.gain.setValueAtTime(0.15, start);
        volume.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
        oscillator.connect(volume).connect(audio.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.2);
      }
    };
    beep();
    const timer = setInterval(beep, 2000);
    return () => {
      clearInterval(timer);
      audio.close();
    };
  }, [active]);
}
