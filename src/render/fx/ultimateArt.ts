import { css, crystal, ellipse, fault, gradient, halo, line, polygon, ramp, type Ctx, type Point } from './inkArt';
import { type BackdropId, STAGE_THEMES, type StageTheme } from './ultimateTimeline';
import { TAU, noise } from './inkStrokes';

export const SKY_W=1000,SKY_H=442;
const white='#f2feff';

function star(c:Ctx,x:number,y:number,r:number,col:string){
  halo(c,x,y,r*1.27,r*1.27,col,.62);
  polygon(c,[[x-r*1.2,y],[x-r*.16,y-r*.15],[x,y-r],[x+r*.14,y-r*.16],
    [x+r*1.21,y],[x+r*.14,y+r*.12],[x,y+r],[x-r*.13,y+r*.13]],white,.97);
}

function plasma(c:Ctx,x:number,y:number,r:number,color:string,tone:string,exposure:number){
  halo(c,x,y,r*2.23,r*2.23,color,exposure);
  const glow=gradient(c.createRadialGradient(x-r*.12,y+r*.65,1,x,y,r),white,tone,color);
  ellipse(c,x,y,r,r,glow,exposure);
  ellipse(c,x,y,r*.985,r*.985,white,.6*exposure,0,1.8);
}

function clouds(c:Ctx,t:StageTheme,seed:number,opacity:number){
  const color=css(t.sky),light=css(t.horizon);
  for(let j=0;j<32;j++){
    const x=noise(seed,j)*1200-124,y=noise(seed+8,j)*231+12;
    const w=30+noise(7,j)*171,h=8+noise(37,j)*28;
    c.save();c.translate(x,y);c.rotate((x-580)*-.00032);
    c.globalAlpha=opacity*(.38+noise(seed+2,j)*.59);
    for(let k=0;k<14;k++){
      const px=k/14*w,s=Math.sin(k/14*Math.PI);
      const size=(.24+noise(37,j*16+k))*h*s;
      ellipse(c,px,4-size*.24,3+size*2.28,1+size,light,.31);
      ellipse(c,px,1-size*.24,3+size*2.48,1+size,color,.74);
    }
    polygon(c,[[-24,5],[w*.57,-3],[w+56,2],[w*.21,7]],color,.89);
    polygon(c,[[-26,8],[w*.38,6],[w+32,6],[w*.45,9]],css(t.accent),.21);
    c.restore();
  }
}

function sea(c:Ctx,t:StageTheme,y:number,seed:number,sun=500){
  c.fillStyle=ramp(c,0,y,0,444,css(t.horizon),css(t.sky),'#061629');
  c.fillRect(0,y,1000,444-y);
  for(let i=0;i<410;i++){
    const x=noise(seed+21,i)*1070-40,z=noise(seed+22,i),at=y+(446-y)*z;
    const span=2+noise(48,i)*(35+79*z);
    const glint=Math.abs(sun-x)<19+z*137+48*noise(seed,i);
    const fill=glint?css(t.light):i%4===0?css(t.accent):css(t.sky);
    polygon(c,[[x-span,at],[x+span*.11,at-.25-z*2.5],[x+span*.57,at],[x-span*.1,at+1]],
      fill,(glint?.71:.36)*noise(seed+26,i));
  }
}

function cliff(c:Ctx,x:number,y:number,w:number,h:number,seed:number,base:string,lit:string){
  const pts:Point[]=[];
  for(let i=0;i<=10;i++)pts.push([x+w*(i/10-.5),y-h*(noise(seed,i)*.18+.04)]);
  pts.push([x+w*.38,y+h*.29],[x+w*.31,y+h*.42],[x+w*.24,y+h*.81],[x+w*.12,y+h*.72],
    [x+w*.02,y+h],[x-w*.14,y+h*.57],[x-w*.2,y+h*.69],[x-w*.41,y+h*.27]);
  polygon(c,pts,base);
  for(let i=1;i<=10;i++){
    const a=pts[i-1]!,b=pts[i]!;
    polygon(c,[a,b,[x+(a[0]-x)*.37,y+h*(.17+.55*noise(seed+21,i))]],
      i%3?lit:'#03081c',.08+.36*noise(seed+33,i));
    line(c,[a,b],lit,1.5,.77);
  }
  for(let j=0;j<5;j++){
    const u=x+w*(noise(seed,j)-.5),v=y+h*(.95+noise(12,j)*.67),r=1+noise(56,j)*w*.033;
    polygon(c,[[u,v],[u-r,v-r],[u-r*.43,v+r*1.4],[u+r,v]],base);
  }
}

function islandLine(c:Ctx,t:StageTheme,y:number,seed:number,high:number){
  for(let i=0;i<3;i++){
    const pts:Point[]=[[0,y+38]];
    for(let j=0;j<=130;j++){
      const x=j*1000/130;
      const p=high*(.48+.22*Math.sin(j*.22+i*4.34)+.1*Math.cos(j*.44+i*.25)+noise(seed+i,j)*.24);
      pts.push([x,y-p*(1-.26*i)*(.28+Math.abs(x-534)/495)+i*16]);
    }
    pts.push([1000,y+38]);
    polygon(c,pts,css(t.sky),.37+i*.23);
    line(c,pts.slice(1,-1),css(t.accent),.9,.34);
  }
}

function frozenWorld(c:Ctx,t:StageTheme) {
  // Blue polar curtains, an arctic shelf in perspective and three distinct
  // distances of crystal spires. All of them stay behind the two fighters.
  for(let i=0;i<166;i++){
    const x=i*6.15,y=132+46*Math.sin(x*.0087)+42*Math.cos(x*.012);
    const col=i%4?'#22ffed':'#78c2ff';
    const b=40+noise(16,i)*83;
    polygon(c,[[x,y],[x+11,y+1],[x+38,y-b],[x+31,y-b]],
      ramp(c,x,y-b,x,y,col+'00',col+'3a',col+'bb'),.28);
  }
  halo(c,501,226,659,169,'#83faff',.54);
  for(let p=0;p<2;p++){
    c.save();c.globalAlpha=p?.78:.44;
    for(let j=0;j<28;j++){
      const x=j*40-41+noise(244+p,j)*49,r=62+noise(82,j+p*18)*121;
      const w=39+noise(p+582,j)*74,h=r*(p?.76:1.41)*(.69+Math.abs(x-474)/909);
      crystal(c,x,335+p*29,w,h,(x-445)*.00062+noise(9,j)*.17-.15,192+j+p*89,true);
    }
    c.restore();
    halo(c,548,321+p*26,788,92,'#ccffff',.63);
  }
  for(const side of [-1,1]){
    for(let j=0;j<9;j++){
      const x=500+side*(210+j*37),h=71+j*16+noise(48,j)*71;
      crystal(c,x,378,49+j*7,h,side*(noise(1,j)*.38-.14),5+j*93+side);
    }
  }
  sea(c,t,357,49);
  c.fillStyle=ramp(c,0,350,0,442,'#94faff','#278db2','#062558');
  c.fillRect(0,354,1000,88);
  for(let j=0;j<55;j++){
    const a=noise(9,j)*1120-60,x=a+(a-510)*.42;
    const y=379+noise(89,j)*63;
    polygon(c,[[a,355],[x-65,y],[x,y-18],[x+64,y+5]],j%2?'#ddffff':'#265999',.23);
    if(j%3===1)fault(c,a,355,x,y,'#2058aa','#cefaff',.97,73+j,0);
  }
  for(let i=0;i<71;i++){
    const x=1000*noise(762,i);
    halo(c,x,365-30*noise(88,i),22+109*noise(17,i),11+noise(50,i)*26,'#ddffff',.48);
  }
  for(let i=0;i<26;i++)star(c,1000*noise(47,i),76+noise(45,i)*264,3+noise(76,i)*8,'#afffff');
}

function fireLine(c:Ctx,y:number,height:number,a:string,b:string,seed:number) {
  for(let i=0;i<69;i++){
    const x=i*16-43;
    const r=78+noise(seed,i)*68,h=(.19+noise(seed+1,i)*.77)*height*(.55+Math.abs(x-500)*.00123);
    c.beginPath();
    c.moveTo(x-r*.34,y+13);
    c.bezierCurveTo(x-r*.61,y-h*.24,x+r*.45,y-h*.65,x-r*.11,y-h);
    c.bezierCurveTo(x+r*.67,y-h*.64,x-r*.17,y-h*.29,x+r*.34,y-h*.67);
    c.bezierCurveTo(x+r*.12,y-h*.35,x+r*.77,y-h*.36,x+r*.35,y+11);
    c.closePath();
    c.fillStyle=ramp(c,0,y-h,0,y,a+'1d',a+'be',a,b);
    c.fill();
  }
}

function eruption(c:Ctx,t:StageTheme,id:BackdropId){
  const iceFire=id==='sanji',lava=id==='akainu',dragon=id==='kaido';
  clouds(c,t,41,.77);
  const a=css(t.accent),b=css(t.light);
  if(lava){
    for(const [x,y,w] of [[60,204,339],[776,138,557],[319,257,464]]){
      const u=x!,v=y!,s=w!;
      const shoulder:Point[]=[[u-s*.59,360],[u-s*.13,v+21],[u-s*.064,v],[u+s*.09,v+5],[u+s*.45,360]];
      polygon(c,shoulder,'#341127');
      for(let n=0;n<12;n++){
        const ox=u+s*(noise(41,n)-.5)*.2;
        fault(c,ox,v+8,u+(ox-u)*4,372,'#f52b09','#ffad27',2+noise(79,n)*4,n,0);
        const dx=(noise(83,n)-.5)*211;
        polygon(c,[[ox-4,v+16],[u+dx,v-69-64*noise(14,n)],[ox+21,v+11]],n%2?a:b,.7);
      }
      halo(c,u,v,162,98,'#ff5d04',.75);
    }
  } else if(dragon){
    c.save();c.translate(538,201);c.rotate(-.17);
    for(let j=0;j<18;j++){
      const r=123+noise(61,j)*221,angle=noise(45,j)*TAU;
      c.beginPath();c.ellipse(0,0,r,r*.56,0,angle,angle+2.7);
      c.strokeStyle=j%3===0?'#ce76ff':'#2c093b';c.globalAlpha=.25+noise(88,j)*.39;
      c.lineWidth=3+noise(41,j)*24;c.stroke();
    }
    c.restore();
    for(let k=0;k<4;k++)fault(c,-46+381*k,-24,64+286*k,255,'#c43afa','#ffc7ff',2.9,77+k);
    halo(c,534,256,337,187,'#fdf067',.47);
  }else if(!iceFire){
    // Billowing vapour around the fire fist.
    for(let i=0;i<56;i++){
      const angle=i*.54,x=505+Math.cos(angle)*461,y=231+Math.sin(angle)*146;
      const r=22+noise(173,i)*44;
      halo(c,x,y,2*r,1.33*r,'#ffc8a0',.23);
      c.beginPath();c.arc(x,y,r*.95,1.86+angle,3.51+angle);
      c.strokeStyle='#ffdcab73';c.lineWidth=1.8;c.stroke();
    }
  }
  islandLine(c,t,359,71,104);
  fireLine(c,404,iceFire?335:lava?146:253,a,b,56);
  if(iceFire){
    for(let i=0;i<12;i++){
      const x=32+i*84;
      fault(c,x,364,x+52*noise(i,47),115+115*noise(i,32),'#39a6fd','#cbffff',1.6,18+i);
    }
  }
  fireLine(c,412,93,b,white,34);
  sea(c,t,392,71);
  halo(c,537,373,592,88,a,.62);
  for(let k=0;k<167;k++){
    const x=noise(48,k)*1000,y=49+noise(199,k)*327,l=noise(117,k)*23;
    polygon(c,[[x,y],[x+l*.42,y-l],[x+3,y+3]],k%4?b:white,.9*noise(302,k));
  }
}
function orbit(c:Ctx,t:StageTheme,id:BackdropId){
  const hole=id==='blackbeard',gravity=id==='fujitora',galaxy=id==='garp',moon=id==='gear5';
  const x=hole?544:moon?410:gravity?717:484,y=hole?173:moon?172:154;
  const lit=css(t.light),a=css(t.accent);
  c.save();c.translate(x,y);c.rotate(hole?-.21:galaxy?-.36:.13);
  if(!moon)for(let i=0;i<365;i++){
    const theta=TAU*noise(827,i),r=44+noise(72,i)*484;
    const u=r*Math.cos(theta),v=r*Math.sin(theta)*(.19+.09*Math.sin(theta*1.5+r*.01));
    const size=12+noise(68,i)*47;
    halo(c,u,v,size*1.9,size,i%4===0?lit:a,.07+noise(87,i)*.21);
    if(i%7===0)star(c,u,v,noise(83,i)*6+2,lit);
  }
  if(!moon)for(let i=0;i<124;i++){
    const d=130+noise(583,i)*357,theta=noise(27,i)*TAU;
    c.beginPath();c.ellipse(0,0,d,d*(hole?.19:.25),0,theta,theta+noise(i,34)*2.5);
    c.lineWidth=.5+2*noise(377,i);c.strokeStyle=i%4?lit:a;
    c.globalAlpha=(1-d/676)*(.13+noise(i,45)*.62);c.stroke();
  }
  c.globalAlpha=1;
  if(hole){
    halo(c,0,0,180,180,'#8d4dff',1);
    ellipse(c,0,0,98,98,'#050318');
    ellipse(c,0,0,100,100,'#eaacff',1,0,3);
    for(let j=0;j<21;j++){
      c.beginPath();c.ellipse(0,0,115+j*2,100+j*.91,0,Math.PI+.44,TAU-.29);
      c.strokeStyle=j%2?'#9d37ff':'#ff9cff';c.lineWidth=1.4;c.globalAlpha=.65*(1-j/22);c.stroke();
    }
    c.globalAlpha=1;
    halo(c,0,15,532,13,'#873bff',.8);
    for(let j=0;j<7;j++)line(c,[[-405,noise(3,j)*10],[-142,5],[0,9],[121,4],[401,-5]],j%2?white:a,1.3+j*.33,.5);
  }else if(moon){
    plasma(c,0,0,106,'#83beff',white,1);
    c.save();c.beginPath();c.arc(0,0,103,0,TAU);c.clip();
    for(let j=0;j<45;j++){
      const px=noise(152,j)*230-115,py=noise(7,j)*220-110,r=noise(58,j)*21;
      if(r>0)ellipse(c,px,py,r,r*.93,'#6f9ed6',.092);
    }
    c.restore();
  }else if(galaxy){
    plasma(c,0,0,69,'#c078ff','#ffba92',.95);
    halo(c,0,0,341,11,'#cbefff',.94);
    star(c,0,0,88,'#fff3c6');
  }else if(gravity){
    for(let j=0;j<6;j++){
      const xx=j*172-631,yy=(j%2===0?154:65)-11*j,d=(j===2?74:16+14*noise(47,j));
      c.save();c.translate(xx,yy);c.rotate(-.74);
      const len=183+d*3.83;
      const streak=ramp(c,0,0,len,0,'#ffffbe','#ff8626','#fa4013c6','#9a4ab900');
      for(let n=0;n<17;n++){
        const sign=(n%2===1?-1:1);
        const edge=sign*(.34+noise(12,n)*.93)*d;
        const reach=len*(.37+noise(23,n)*.72);
        c.beginPath();c.moveTo(-d*.58,edge*.56);
        c.bezierCurveTo(reach*.14,edge*1.82,reach*.26,edge*.41,reach,edge*.51);
        c.quadraticCurveTo(reach*.29,-edge*.21,0,-edge*.24);c.closePath();
        c.fillStyle=streak;c.globalAlpha=.54;c.fill();
      }
      c.globalAlpha=1;
      for(let n=0;n<29;n++){
        const u=len*noise(86,n),v=(noise(76,n)-.5)*d*3.6;
        line(c,[[u,v],[u+noise(79,n)*44,v]],n%2?'#ff822e':'#ffd992',1.3,.71);
      }
      c.restore();
      halo(c,xx,yy,d*2.7,d*2.7,'#ff9318',.96);
      ellipse(c,xx,yy,d,d,ramp(c,xx,yy-d,xx-d*.5,yy+d,'#260e25','#6d2222','#fe7a11','#fff6c8'));
      for(let k=0;k<5;k++)fault(c,xx-d*.48,yy,xx+Math.cos(k)*d*.84,yy+Math.sin(2*k)*d*.75,'#ff5433','#feb745',1.16,j+k,0);
    }
  }
  c.restore();
  if(!moon)islandLine(c,t,363,19,87);
  if(gravity){
    for(let i=0;i<17;i++)cliff(c,noise(33,i)*1032,186+noise(113,i)*153,13+noise(15,i)*63,48*noise(17,i),i,'#1b123b','#fb915c');
  }
  sea(c,t,370,85);
  for(let i=0;i<122;i++){
    const u=noise(36,i)*1020,v=316+noise(37,i)*101;
    const r=14+noise(103,i)*52;
    halo(c,u,v,r*2,r,moon?'#c7ccff':a,moon?.78:.25);
    if(moon)ellipse(c,u,v+.5*r,r*1.34,r,ramp(c,0,v-r,0,v+1.5*r,'#fbffff','#a1bdff','#344b8a'),.82);
  }
}

function waves(c:Ctx,t:StageTheme,id:BackdropId){
  const shock=id==='whitebeard',quiet=id==='rayleigh';
  const x=quiet?667:id==='roger'?660:497;
  if(quiet)plasma(c,x,147,84,'#87bcff','#d8fbff',.99);
  if(id==='roger')plasma(c,x,248,123,'#ff6917','#ffffac',.95);
  clouds(c,t,27,.75);
  islandLine(c,t,316,83,107);
  sea(c,t,293,6,x);
  if(shock){
    for(const side of [-1,1]){
      c.save();c.translate(500,0);c.scale(side,1);
      for(let j=0;j<4;j++){
        const x0=236+34*j,y0=151+38*j;
        c.beginPath();c.moveTo(541,394);c.lineTo(561,y0+23);
        c.bezierCurveTo(x0+136,y0+43,x0+86,y0-106,x0,y0+17);
        c.bezierCurveTo(x0+49,y0-8,x0+113,y0+76,x0-133,388);
        c.closePath();c.fillStyle=ramp(c,0,y0-21,0,398,'#b4ffff','#4eaac6','#0d508c','#062046');c.fill();
        c.lineWidth=4.5;c.strokeStyle='#97f8ff';c.stroke();
        for(let i=0;i<43;i++){
          const q=noise(98,i),u=x0+q*248,v=y0-28+q*66-25*Math.sin(q*TAU)+noise(89,i)*29;
          const r=2+noise(64,i)*19;
          ellipse(c,u,v,r*1.3,r,white,.47);
          ellipse(c,u-12,v-18,r*.26,r*.31,white,.89);
        }
      }
      c.restore();
    }
    for(let i=0;i<17;i++){
      const a=TAU*i/17;
      fault(c,533,177,533+583*Math.cos(a),177+356*Math.sin(a),'#4fceff','#e7ffff',i%3?2.5:5.2,34+i);
    }
  } else if(id==='beckman'){
    for(let j=0;j<7;j++){
      const u=160*j+16,v=289+noise(42,j)*44,r=64+noise(59,j)*72;
      const col='#141526';
      polygon(c,[[u-r*.63,v-14],[u+r*.65,v-18],[u+r*.41,v+15],[u-r*.37,v+15]],col);
      line(c,[[u,v-128],[u,v]],col,3);
      for(let i=0;i<3;i++){
        const y=v-104+i*27,r0=r*(.21+i*.07);
        polygon(c,[[u-r0,y],[u+r0,y-3],[u+r0+6,y+21],[u-r0+1,y+24]],col,.94);
        line(c,[[u-r0-4,y-1],[u+r0+4,y-4]],col,2);
      }
      for(const d of [-1,1])line(c,[[u,v-113],[u+d*r*.56,v-9]],col,1.3);
      halo(c,u,v-11,64,21,'#e77123',.97);
    }
    for(let j=0;j<45;j++){
      const x=noise(45,j)*1176-68,y=79+noise(65,j)*254,w=noise(45,j+7)*235;
      polygon(c,[[x-w,y+w*.23],[x,y-2],[x+11,y],[x,y+1]],ramp(c,x-w,y,x+9,y,'#ff701200','#ffb334','#fffaab'));
    }
  } else if(quiet){
    for(let i=0;i<9;i++){
      const y=340-noise(58,i)*133;
      polygon(c,[[54,y+31],[933,y-134],[512,y-62]],css(t.light),.18+noise(73,i)*.61);
    }
  }else {
    for(let i=0;i<12;i++){
      const x0=noise(537,i)*1000;
      fault(c,x0,-21,x0+(i%2?1:-1)*(82+noise(84,i)*229),326,
        id==='bigmom'?'#bf46ff':'#d70f28',id==='bigmom'?'#ffddff':'#fff3b0',i%4?1.6:3.8,209+i);
    }
    if(id==='bigmom')fireLine(c,386,148,'#ff4c19','#ffcd46',47);
    if(id==='shanks'||id==='roger'){
      const tilt=id==='shanks'?1:-1;
      for(let k=0;k<12;k++){
        const x=500+noise(182,k)*61,y=193+noise(91,k)*46;
        c.save();c.translate(x,y);c.rotate(tilt*(-.28+noise(15,k)*.11));
        const w=2+noise(13,k)*22;
        polygon(c,[[-599,9],[117,-w],[616,-20],[130,w*.34]],k%2?'#0e0616':'#ff2535',.82);
        c.restore();
      }
    }
  }
}
function sunburst(c:Ctx,t:StageTheme,id:BackdropId){
  const x=id==='kizaru'?253:509,y=id==='kizaru'?94:188;
  const a=css(t.accent),lit=css(t.light);
  if(id!=='kizaru')for(let j=0;j<72;j++){
    const angle=j/72*TAU;
    const w=.002+noise(481,j)*.031;
    const d=743;
    polygon(c,[[x,y],[x+Math.cos(angle-w)*d,y+Math.sin(angle-w)*d],[x+Math.cos(angle+w)*d,y+Math.sin(angle+w)*d]],
      j%3?a:lit,.32+.29*noise(9,j));
  }
  if(id==='kizaru'){
    for(let j=0;j<38;j++){
      const u=j*39-376+noise(14,j)*59,h=noise(44,j)*18;
      const offset=297+noise(76,j)*148;
      const paint=j%3?a:lit;
      polygon(c,[[u,0],[u+2+h,0],[u+offset,423],[u+offset-h*.48,414]],
        ramp(c,0,0,0,418,paint+'35',paint,paint+'ea',paint+'00'),.67);
      const q=noise(51,j)*.68+.12;
      star(c,u+offset*q,q*419,h*1.08,lit);
    }
  }else for(const r of [121,131,174,182,189]){
    ellipse(c,x,y,r,r,lit,.84,0,r===182?4:1.8);
    for(let i=0;i<24;i++){
      const theta=i*TAU/24;
      ellipse(c,x+Math.cos(theta)*r,y+Math.sin(theta)*r,4,4,lit,.94);
    }
  }
  plasma(c,x,y,id==='kizaru'?88:99,a,lit,1);
  islandLine(c,t,326,308,149);
  sea(c,t,343,31,x);
}

function grove(c:Ctx,t:StageTheme,id:BackdropId) {
  const green=id==='ryokugyu',a=css(t.accent),lit=css(t.light);
  clouds(c,t,73,.62);
  for(let i=0;i<19;i++){
    const x=67*i-55;
    polygon(c,[[x,0],[x+44,0],[x-124,411],[x-261,436]],ramp(c,0,0,0,435,lit+'04',lit+'8f',a+'00'),.52);
  }
  islandLine(c,t,366,97,193);
  for(let i=0;i<58;i++){
    const x=1008*noise(52,i),h=49+noise(44,i)*261*Math.abs(x-501)/406;
    const s=6+noise(17,i)*25;
    const d=x>500?-1:1;
    c.save();c.translate(x,373);c.rotate(d*noise(67,i)*.42);c.globalAlpha=.39+.54*noise(895,i);
    polygon(c,[[-s,0],[-s*.36,-h],[s*.27,-h],[s*.52,-h*.28],[s*1.33,6]],css(t.sky));
    line(c,[[s*d*.2,-h],[s*d*.39,-h*.31],[s*d*1.14,-5]],a,1.4,.89);
    for(let j=0;j<5;j++){
      const k=j%2?1:-1,u=s*k*(1.2+1.33*noise(i,j+13)),v=-(.34+noise(i,j+2)*.61)*h;
      polygon(c,[[0,v],[u*.6,v-s*.65],[u,v-s*2.3],[u*.5,v-s*1.01],[0,v-s*.53]],css(t.sky));
      if(green){
        ellipse(c,u,v-s*2.32,s*1.24,s*.67,ramp(c,0,v-s*3.09,0,v-s*1.78,'#4b9852','#042c32'));
      }
    }
    c.restore();
  }
  if(!green)for(let j=0;j<2;j++){
    c.save();c.translate(501,221);c.rotate(j===0?.55:-.55);
    polygon(c,[[-492,19],[92,-28],[495,-18],[53,16]],a,.72);
    polygon(c,[[-422,14],[55,-9],[418,-16],[41,6]],lit,.94);
    c.restore();
  }
  c.fillStyle=ramp(c,0,339,0,442,css(t.sky)+'00',css(t.sky),a);c.fillRect(0,339,1000,104);
  for(let i=0;i<156;i++){
    const x=noise(78,i)*1000,y=noise(77,i)*378,r=noise(6,i)*8;
    polygon(c,[[x-r,y+r],[x,y-r*.51],[x+r,y-r],[x+r*.22,y+r*.2]],i%2?a:lit,.68);
  }
}

/** Original temporary environment art. Created on entering a bout with a
 * matching fighter and reused as a single textured plane in every round. */
export function paintVista(c:Ctx,id:BackdropId) {
  const t=STAGE_THEMES[id];
  const sky=css(t.sky),lit=css(t.light),a=css(t.accent);
  c.save();c.lineJoin='round';c.lineCap='round';
  c.fillStyle=ramp(c,0,0,0,442,sky,sky,css(t.horizon),a,sky);
  c.fillRect(0,0,1000,442);
  halo(c,516,216,464,222,a,.57);
  for(let j=0;j<370;j++){
    const x=noise(719,j)*1000,y=noise(725,j)*409;
    if(j%29===0)star(c,x,y,4+noise(923,j)*8,lit);
    else ellipse(c,x,y,.73,.63,lit,noise(618,j)*.98);
  }
  switch(id){
    case 'aokiji':frozenWorld(c,t);break;
    case 'luffy':case 'sanji':case 'akainu':case 'kaido':eruption(c,t,id);break;
    case 'blackbeard':case 'garp':case 'fujitora':case 'gear5':orbit(c,t,id);break;
    case 'shanks':case 'roger':case 'whitebeard':case 'rayleigh':case 'beckman':case 'bigmom':waves(c,t,id);break;
    case 'kizaru':case 'sengoku':sunburst(c,t,id);break;
    case 'ryokugyu':case 'gaban':grove(c,t,id);break;
    case 'shiki':
      plasma(c,560,123,78,'#ff982a',lit,.84);
      clouds(c,t,74,.51);
      for(let i=0;i<23;i++){
        const u=noise(27,i)*990,v=noise(933,i)*212+84,s=.29+noise(888,i)*.76;
        cliff(c,u,v,173*s,95*s,i+46,'#422433','#ffbb44');
      }
      islandLine(c,t,391,71,93);
      sea(c,t,378,26);
      break;
    case 'rocks':
      islandLine(c,t,344,73,186);
      for(let j=0;j<10;j++){
        const x=noise(11,j)*1034;
        fault(c,553,116,x,noise(719,j)*490,sky,'#ff2746',noise(13,j)*5+1,436+j);
      }
      for(let i=0;i<25;i++){
        const x=500+noise(341,i)*85,w=5+noise(79,i)*61;
        polygon(c,[[718,0],[x+w,144],[x+3,198],[248,407],[x-w,157]],i%3?'#1b071e':'#ff273d',.82);
      }
      fault(c,707,0,238,407,'#ff001d','#ffe481',4.1,56);
      sea(c,t,386,98);
      break;
    case 'zoro':
      plasma(c,502,164,119,'#7044d8','#50ffd1',.69);
      for(let j=0;j<69;j++){
        const u=noise(76,j),x=488+u*34,y=67+u*321;
        const rx=80+400*(1-u)**2;
        c.beginPath();c.ellipse(x,y,rx,rx*.19,-.18,j,3.1+j);
        c.lineWidth=2+noise(27,j)*16;c.strokeStyle=j%3?sky:a;c.globalAlpha=.24+noise(14,j)*.64;c.stroke();c.globalAlpha=1;
      }
      for(let i=0;i<3;i++){
        c.beginPath();c.moveTo(38+i*117,421);
        c.bezierCurveTo(363+i*48,304,364+i*76,93,836+i*83,16);
        c.bezierCurveTo(384+i*74,115,360+i*77,325,38+i*117,421);
        c.fillStyle=ramp(c,38,422,838,4,'#2fd3c700','#aaffcf','#f1fff9','#8affcc18');c.fill();
      }
      islandLine(c,t,374,18,131);sea(c,t,387,57);
      break;
  }
  const shade=c.createRadialGradient(500,235,121,500,235,547);
  shade.addColorStop(0,'#01041300');shade.addColorStop(.53,'#0207251c');shade.addColorStop(1,'#040519a6');
  c.fillStyle=shade;c.fillRect(0,0,1000,442);
  c.fillStyle=ramp(c,0,376,0,442,'#060c2400',sky+'52','#071729ce');
  c.fillRect(0,376,1000,66);
  c.restore();
}
