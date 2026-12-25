// PDF A4 gerado localmente. Todas as medidas do desenho estão em milímetros.
function createPapercraft(textureCanvas, parts, slim, name, preview) {
  const unit = 3, mm = 72 / 25.4;
  const ops = [];
  // A imagem e o PDF usam as mesmas coordenadas e a mesma composição.
  const page = preview.getContext('2d');
  const scale = preview.width/210;
  page.setTransform(scale,0,0,scale,0,0);
  page.fillStyle = '#fff';
  page.fillRect(0,0,210,297);
  page.imageSmoothingEnabled = false;
  const css = rgb => 'rgb('+rgb.split(' ').map(c => Math.round(Number(c)*255)).join(',')+')';
  const ink = '0.10 0.15 0.21', green = '0.02 0.41 0.37';
  const smoke = '0.30 0.36 0.43', paper = '0.91 0.95 0.95';
  const n = x => String(+x.toFixed(4));
  const xy = (x,y) => n(x*mm)+' '+n((297-y)*mm);
  const hex = c => c.toString(16).padStart(2,'0');
  // O conteúdo inteiro é ASCII, incluindo textos codificados em WinAnsi.
  function label(x,y,size,text,bold=false,color=ink) {
    page.fillStyle = css(color);
    page.font = (bold ? 'bold ' : '')+(size/mm)+'px Arial, sans-serif';
    page.fillText(text,x,y);
    const str = Array.from(text).map(c => hex(c.charCodeAt(0)<=255 ? c.charCodeAt(0) : 63)).join('');
    ops.push('BT /F'+(bold?2:1)+' '+size+' Tf '+color+' rg '+xy(x,y)+' Td <'+str+'> Tj ET');
  }
  function line(x,y,X,Y,fold=false) {
    page.save();
    page.beginPath();
    page.moveTo(x,y);
    page.lineTo(X,Y);
    if (fold) {
      page.lineWidth=0.55/mm;
      page.strokeStyle='white';
      page.stroke();
      page.setLineDash([3/mm,2/mm]);
    }
    page.lineWidth=0.46/mm;
    page.strokeStyle=css(ink);
    page.stroke();
    page.restore();
    const seg = xy(x,y)+' m '+xy(X,Y)+' l S';
    if (fold) ops.push('1 1 1 RG 0.55 w [] 0 d '+seg);
    ops.push(ink+' RG 0.46 w '+(fold?'[3 2]':'[]')+' 0 d '+seg);
  }
  // A base da aba é uma dobra. Somente os outros três lados recebem corte.
  function flap(x,y,X,Y,dx,dy) {
    const sx = Math.sign(X-x)*2.5, sy = Math.sign(Y-y)*2.5;
    page.beginPath();
    page.moveTo(x,y);
    page.lineTo(x+dx+sx,y+dy+sy);
    page.lineTo(X+dx-sx,Y+dy-sy);
    page.lineTo(X,Y);
    page.fillStyle=css(paper);
    page.fill();
    page.lineWidth=0.46/mm;
    page.strokeStyle=css(ink);
    page.stroke();
    const path = xy(x,y)+' m '+xy(x+dx+sx,y+dy+sy)+' l '+xy(X+dx-sx,Y+dy-sy)+' l '+xy(X,Y)+' l';
    ops.push(paper+' rg '+ink+' RG 0.46 w [] 0 d '+path+' B');
    line(x,y,X,Y,true);
  }

  // Compõe a roupa sobre a base apenas no molde, sem modificar a textura.
  const tile = document.createElement('canvas');
  const brush = tile.getContext('2d',{willReadFrequently:true});
  function face(part,index,x,y) {
    const [u,v,w,h] = part.base[index].rect;
    const [a,b] = part.outer[index].rect;
    tile.width=w; tile.height=h;
    brush.fillStyle='#fff';
    brush.fillRect(0,0,w,h);
    brush.drawImage(textureCanvas,u,v,w,h,0,0,w,h);
    brush.drawImage(textureCanvas,a,b,w,h,0,0,w,h);
    page.save();
    page.translate(x,index===5 ? y+h*unit : y);
    if (index===5) page.scale(1,-1);
    page.drawImage(tile,0,0,w*unit,h*unit);
    page.restore();
    const data=brush.getImageData(0,0,w,h).data;
    let rgb='';
    for (let row=0;row<h;row++) {
      // A face inferior abre para baixo a partir da frente.
      const sourceRow = index===5 ? h-1-row : row;
      for (let col=0;col<w;col++) {
        const k=4*(sourceRow*w+col);
        rgb+=hex(data[k])+hex(data[k+1])+hex(data[k+2]);
      }
    }
    ops.push('q '+n(w*unit*mm)+' 0 0 '+n(h*unit*mm)+' '+xy(x,y+h*unit)+' cm',
      'BI /W '+w+' /H '+h+' /CS /RGB /BPC 8 /I false /F /AHx ID',rgb+'>','EI Q');
  }

  function net(i,x,top) {
    const part=parts[i];
    const w=part.w*unit,h=part.h*unit,d=part.d*unit;
    const a=x+d,b=a+w,c=b+d,end=c+w;
    const y=top+d,bottom=y+h;
    label(x,top-3.5,9.5,'0'+(i+1)+'   '+part.label,true,green);
    face(part,2,x,y);
    face(part,0,a,y);
    face(part,3,b,y);
    face(part,1,c,y);
    face(part,4,a,top);
    face(part,5,a,bottom);
    for (const edge of [a,b,c]) line(edge,y,edge,bottom,true);
    line(x,y,x,bottom);
    flap(end,y,end,bottom,4.5,0);
    for (const [left,right] of [[x,a],[b,c],[c,end]]) {
      flap(left,y,right,y,0,-4);
      flap(left,bottom,right,bottom,0,4);
    }
    for (const [edge,sign] of [[y,-1],[bottom,1]]) {
      const far=edge+sign*d;
      line(a,edge,b,edge,true);
      line(a,edge,a,far);
      line(b,edge,b,far);
      line(a,far,b,far);
    }
  }

  label(12,15,19,'Papercraft',true);
  label(12,21,9,name.slice(0,30)+'   /   '+(slim?'Slim':'Clássico'),false,smoke);
  label(119,13,9,'A4   /   Imprima em tamanho real (100%)',true,green);
  line(119,19,126,19); label(128,20,8,'Corte');
  line(143,19,150,19,true); label(152,20,8,'Dobra');
  flap(169,20,179,20,0,-3); label(181,20,8,'Cola');
  line(12,25,198,25);
  net(0,12,36);
  net(1,120,36);
  net(2,21,123);
  net(3,131,123);
  net(4,21,199);
  net(5,131,199);
  // Referência de montagem entre as duas colunas de peças.
  label(89,142,8,'VISTA FRONTAL',true,green);
  for (const [i,dx,dy] of [[0,-4,0],[1,-4,8],[2,-4-parts[2].w,8],[3,4,8],[4,-4,20],[5,0,20]]) {
    const p=parts[i],x=105+dx*1.25,y=149+dy*1.25;
    ops.push('q '+n(1.25/unit)+' 0 0 '+n(1.25/unit)+' '+xy(x,y)+' cm');
    page.save();
    page.translate(x,y);
    page.scale(1.25/unit,1.25/unit);
    page.translate(0,-297);
    face(p,0,0,297);
    page.restore();
    page.strokeStyle=css(smoke);
    page.lineWidth=0.25/mm;
    page.strokeRect(x,y,p.w*1.25,p.h*1.25);
    ops.push('Q');
    ops.push(smoke+' RG 0.25 w [] 0 d '+xy(x,y+p.h*1.25)+' '+n(p.w*1.25*mm)+' '+n(p.h*1.25*mm)+' re S');
  }
  line(12,265,198,265);
  label(12,272,10,'Montagem',true,green);
  label(12,278,9,'Recorte o contorno de cada peça, dobre nas linhas tracejadas e cole as abas por dentro.');
  label(12,283,9,'Cole as pernas sob o tronco, os braços nas laterais e a cabeça centralizada sobre os ombros.');
  label(12,288,8,'Direita e esquerda são as do personagem. A segunda face de cada faixa é a frente.',false,smoke);

  const stream=ops.join('\n')+'\n';
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+xy(210,0)+'] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    '<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream'
  ];
  let pdf='%PDF-1.4\n';
  const offsets=[];
  objects.forEach((obj,i)=>{
    offsets.push(pdf.length);
    pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';
  });
  const start=pdf.length;
  pdf+='xref\n0 7\n0000000000 65535 f \n';
  for (const offset of offsets) pdf+=String(offset).padStart(10,'0')+' 00000 n \n';
  pdf+='trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';
  return new Blob([pdf],{type:'application/pdf'});
}
