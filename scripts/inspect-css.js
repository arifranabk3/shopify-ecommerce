const http = require('http');

http.get('http://localhost:3000/dashboard', res => {
  let body = '';
  res.on('data', d => body += d);
  res.on('end', () => {
    const links = body.match(/<link[^>]+>/g) || [];
    console.log('STATUS:', res.statusCode);
    console.log('FOUND LINKS:', links.filter(l => l.includes('stylesheet') || l.includes('.css')));
    const hasTailwindClasses = body.includes('bg-background') && body.includes('bg-sidebar');
    console.log('CONTAINS TAILWIND CLASSES IN HTML:', hasTailwindClasses);
    
    // Check if css file is requested and exists
    const cssMatch = body.match(/\/(_next\/static\/css\/[^"]+\.css)/);
    if (cssMatch) {
      console.log('CSS URL FOUND:', cssMatch[1]);
      http.get(`http://localhost:3000/${cssMatch[1]}`, cssRes => {
        let cssBody = '';
        cssRes.on('data', c => cssBody += c);
        cssRes.on('end', () => {
          console.log('CSS STATUS:', cssRes.statusCode, 'LENGTH:', cssBody.length);
          console.log('CSS HAS COLOR-SIDEBAR:', cssBody.includes('#252923') || cssBody.includes('var(--color-sidebar)'));
        });
      });
    } else {
      console.log('NO NEXT STATIC CSS MATCHED IN HTML');
    }
  });
}).on('error', e => console.error(e));
