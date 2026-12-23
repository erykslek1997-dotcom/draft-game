import { pb2PeakSpan } from '../src/engine/pb2Peak';
for (const n of ['LeBron James', 'Michael Jordan', 'Kobe Bryant', 'Stephen Curry', 'Tim Duncan', 'Kevin Durant', 'Dwyane Wade', 'Shaquille O\'Neal', 'Kawhi Leonard', 'Anthony Davis', 'Giannis Antetokounmpo', 'Nikola Jokic', 'Hakeem Olajuwon', 'Magic Johnson', 'Larry Bird']) console.log(n, pb2PeakSpan(n)?.spanLabel);
