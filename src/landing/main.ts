// Landing page (/): Timmy waves hello, and the join box sends a phone to /play/?code=ABCD.
import './landing.css';
import { hostSvg } from '../host/character';
import { ROOM_CODE_LENGTH } from '../shared/protocol';

const paudie = document.getElementById('paudie');
if (paudie) paudie.innerHTML = hostSvg('intro');

const form = document.getElementById('join') as HTMLFormElement | null;
const input = document.getElementById('code') as HTMLInputElement | null;
const msg = document.getElementById('join-msg');

/** Letters only, upper case, at most ROOM_CODE_LENGTH long. */
export function cleanCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, ROOM_CODE_LENGTH);
}

if (form && input) {
  input.addEventListener('input', () => {
    input.value = cleanCode(input.value);
    if (msg) msg.textContent = '';
  });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const code = cleanCode(input.value);
    if (code.length !== ROOM_CODE_LENGTH) {
      if (msg) msg.textContent = `The room code has ${ROOM_CODE_LENGTH} letters (it is on the TV).`;
      input.focus();
      return;
    }
    location.href = `/play/?code=${code}`;
  });
}
