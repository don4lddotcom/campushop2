// Shared by the website and the API. The server is the source of truth for prices.
export const SERVICE_CHARGE = 50;

export const PICKUPS = [
  { id: 'estate', name: 'Off-campus estate gate', fare: 700 },
  { id: 'gateA', name: 'Hostel Gate A', fare: 500 },
  { id: 'gateB', name: 'Hostel Gate B', fare: 500 },
  { id: 'main', name: 'Main Campus Gate', fare: 300 },
];

export const DROPOFFS = ['Lecture Block A', 'Lecture Block B', 'Library', 'Sports Complex', 'Main Campus Gate'];

export const TIMES = ['7:00 AM', '7:30 AM', '8:00 AM', '8:30 AM'];

export const naira = (n) => `\u20A6${Number(n).toLocaleString('en-NG')}`;
