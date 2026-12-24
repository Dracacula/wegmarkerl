import { vi } from 'vitest';
import { resetAndroidAppForTests } from '@/lib/androidApp';

interface Sent {
  id: number;
  method: string;
  params: Record<string, unknown>;
}

/** Stands in for the Android app. Methods listed in `answers` are answered at once, the rest by the test. */
export function installFakeApp(answers: Record<string, unknown>) {
  const sent: Sent[] = [];
  let listener: ((event: MessageEvent<string>) => void) | null = null;
  const reply = (message: unknown) => listener?.({ data: JSON.stringify(message) } as MessageEvent<string>);

  vi.stubGlobal('wegmarkerlApp', {
    addEventListener: (_type: 'message', next: (event: MessageEvent<string>) => void) => {
      listener = next;
    },
    postMessage: (text: string) => {
      const message = JSON.parse(text) as Sent;
      sent.push(message);
      if (message.method in answers) {
        const answer = answers[message.method];
        const result = typeof answer === 'function' ? (answer as (params: unknown) => unknown)(message.params) : answer;
        queueMicrotask(() => reply({ id: message.id, ok: true, result: result ?? null }));
      }
    },
  });

  return {
    sent,
    calls: (method: string) => sent.filter((message) => message.method === method).map((message) => message.params),
    answer: (index: number, result: unknown) => reply({ id: sent[index].id, ok: true, result }),
    refuse: (index: number) => reply({ id: sent[index].id, ok: false }),
    event: (name: string, data: unknown) => reply({ event: name, data }),
  };
}

export function keepTripsOnPhone() {
  vi.stubGlobal('location', { ...window.location, hostname: '127.0.0.1' });
}

export function removeFakeApp() {
  vi.unstubAllGlobals();
  resetAndroidAppForTests();
}
