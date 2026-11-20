// What the coach says, and a small wrapper around the browser's speech synthesis.
import { LM } from './landmarks.js';

export const FAULT_INFO = Object.freeze({
  chin: { say: "Chin didn't clear the bar", show: "Chin didn't clear the bar", joints: [LM.NOSE] },
  partial: { say: 'Pull higher', show: 'Partial rep: pull higher', joints: [LM.LEFT_ELBOW, LM.RIGHT_ELBOW] },
  'no-lockout': {
    say: 'Half rep. Straighten your arms at the bottom',
    show: 'Half rep: straighten your arms at the bottom',
    joints: [LM.LEFT_ELBOW, LM.RIGHT_ELBOW],
  },
  kipping: {
    say: 'No kipping. Keep it strict',
    show: 'Kipping: keep your legs still',
    joints: [LM.LEFT_KNEE, LM.RIGHT_KNEE, LM.LEFT_HIP, LM.RIGHT_HIP],
  },
});

/** Maps a counter event to {say, show, tone} for the UI and voice, or null. */
export function coachLine(ev) {
  switch (ev.type) {
    case 'set-start':
      return { say: 'Ready', show: 'Set started', tone: 'info' };
    case 'rep':
      return { say: String(ev.reps), show: null, tone: 'good' };
    case 'no-rep': {
      const info = ev.faults.map((f) => FAULT_INFO[f]).filter(Boolean);
      return {
        say: `No rep. ${info[0]?.say ?? ''}`.trim(),
        show: info.map((i) => i.show).join(' · '),
        tone: 'bad',
      };
    }
    case 'set-end': {
      if (ev.reps === 0 && !ev.noReps) return null;
      const reps = `${ev.reps} ${ev.reps === 1 ? 'rep' : 'reps'}`;
      return { say: `Set done. ${reps}.`, show: `Set done: ${reps}`, tone: 'info' };
    }
    default:
      return null;
  }
}

export class VoiceCoach {
  constructor({ synth = globalThis.speechSynthesis, Utterance = globalThis.SpeechSynthesisUtterance } = {}) {
    this.synth = synth;
    this.Utterance = Utterance;
    this.supported = !!(synth && Utterance);
    this.enabled = this.supported;
  }

  /** iOS only allows speech after a user gesture: call this from a tap handler. */
  unlock() {
    if (!this.supported || this.unlocked) return;
    this.unlocked = true;
    const u = new this.Utterance('');
    u.volume = 0;
    this.synth.speak(u);
  }

  say(text) {
    if (!this.enabled || !text) return;
    // Never let feedback pile up behind the action: drop anything still queued.
    if (this.synth.pending) this.synth.cancel();
    const u = new this.Utterance(text);
    u.lang = 'en-US';
    u.rate = 1.1;
    this.synth.speak(u);
  }

  setEnabled(on) {
    this.enabled = on && this.supported;
    if (!this.enabled && this.supported) this.synth.cancel();
  }
}
