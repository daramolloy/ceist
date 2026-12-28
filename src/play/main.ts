// Phone controller (ticket B). Placeholder until the play UI lands.
import { wsPath } from '../shared/protocol';

const app = document.getElementById('app')!;
app.textContent = 'Ceist! play screen. Socket path: ' + wsPath('ABCD', 'play');
