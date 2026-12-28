// Placeholder: ticket A builds the watch screen here.
import { wsPath } from '../shared/protocol';

const app = document.getElementById('app')!;
app.textContent = 'Ceist! watch screen (coming soon). Socket path: ' + wsPath('ABCD', 'watch');
