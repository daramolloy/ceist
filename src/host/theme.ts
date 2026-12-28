// Answer colours, in choice order 0-3. The phone buttons (ticket B, /play) should
// import this so the TV and the phones always match.
export const ANSWER_COLOURS = [
  { name: 'red', hex: '#FF2E4D', shape: '▲' },
  { name: 'blue', hex: '#1E7BFF', shape: '◆' },
  { name: 'green', hex: '#14C76A', shape: '●' },
  { name: 'yellow', hex: '#FFC21A', shape: '■' },
] as const;
