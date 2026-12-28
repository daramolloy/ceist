// Placeholder: ticket A builds the host screen here.
import { wsPath } from '../shared/protocol';

const app = document.getElementById('app')!;
app.textContent = 'Ceist! host screen (coming soon). Socket path: ' + wsPath('ABCD', 'host');
