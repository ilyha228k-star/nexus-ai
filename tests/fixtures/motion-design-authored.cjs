// Original authored motion studies, not provider responses. Same bounded scene graph
// used by the live planner, with reusable text/rect/pill/row and cursor components.
const E={
 ink:"#161f24", muted:"#657780", light:"#e7edec", paper:"#ffffff",
 teal:"#197d70", mint:"#d9f1e7", lime:"#d6f65e", navy:"#1a2630"
};
const T=(text,x,y,w,h,fontSize,color=E.ink,fontWeight="700",textAlign="left",extra={})=>({type:"text",text,x,y,w,h,fontSize,color,fontWeight,textAlign,...extra});
const R=(x,y,w,h,color,radius=12,extra={})=>({type:"rect",x,y,w,h,color,radius,...extra});
const C=(x,y,r,color,extra={})=>({type:"circle",x,y,r,color,...extra});
const entry=(y,start=.0,end=.18)=>({keys:[{t:0,y:y+.045,opacity:0},{t:Math.max(.001,start),y:y+.045,opacity:0},{t:end,y,opacity:1},{t:1,y,opacity:1}].filter((k,i,a)=>!i||k.t>a[i-1].t),easing:"smooth"});
const cursor=(x,y,keys)=>({type:"path",path:"M 8 4 L 72 58 L 45 58 L 58 88 L 46 94 L 32 64 L 10 82 Z",viewBox:"0 0 100 100",x,y,w:.062,h:.036,color:"#ffffff",stroke:"#18242c",strokeWidth:2,keys,easing:"smooth"});
const check=(x,y,color=E.teal,extra={})=>({type:"path",path:"M 12 49 L 38 75 L 89 17 L 100 28 L 38 94 L 0 59 Z",viewBox:"0 0 100 100",x,y,w:.027,h:.015,color,...extra});
const row=(y,label,statusColor=E.muted)=>[R(.50,y,.70,.069,"#f3f6f6",7),C(.216,y,.016,"#e0e7e7"),T(label,.258,y,.43,.047,.037,E.ink,"600"),C(.80,y,.013,statusColor)];
function makeMotionDemo(style){
 if(style==="Kinetic Typography")return {duration:4,background:"#172228",backgroundGradient:["#172228","#222f37"],layers:[
  R(.5,.10,.82,.003,"#52626b",0),T("FIELD NOTES",.09,.075,.45,.04,.032,"#adc2ca","600"),T("01",.91,.075,.12,.04,.032,E.lime,"600","right"),
  R(.104,.37,.024,.17,E.lime,0,{keys:[{t:0,scale:.05,opacity:0},{t:.18,scale:1,opacity:1},{t:1,scale:1,opacity:1}],easing:"smooth"}),
  T("LESS",.15,.32,.76,.14,.19,"#f7f9f8","900","left",entry(.32,.02,.23)),
  T("NOISE.",.15,.45,.76,.14,.19,"#f7f9f8","900","left",entry(.45,.14,.34)),
  R(.50,.56,.82,.003,"#52626b",0),
  T("MORE",.09,.67,.82,.12,.16,E.lime,"900","left",entry(.67,.34,.54)),
  T("FOCUS.",.09,.80,.82,.12,.16,E.lime,"900","left",entry(.80,.50,.70)),
  T("MAKE SPACE FOR WHAT MATTERS.",.09,.91,.82,.04,.029,"#adc2ca","600","left",entry(.91,.68,.82))
 ]};
 if(style==="SaaS / Keynote Motion")return {duration:4,background:E.light,backgroundGradient:["#f6f8f7","#dbe9e7"],layers:[
  T("WORKFLOW / 01",.09,.08,.70,.035,.032,E.teal,"600"),
  T("Next step.\nIn sight.",.09,.19,.82,.17,.125,E.navy,"800","left",entry(.19,0,.14)),
  R(.50,.55,.85,.49,"#bacbc8",23,{opacity:.23,shadowColor:"#8aa8a2",shadowBlur:22,shadowOffsetY:9}),
  R(.50,.53,.85,.49,E.paper,23),
  R(.50,.327,.79,.004,"#e2e9e7",0),
  T("Today's board",.16,.30,.65,.048,.05,E.ink,"700"),
  T("PLAN / 03 TASKS",.16,.36,.65,.033,.025,E.muted,"600"),
  ...row(.425,"Sketch layout",E.teal),...row(.515,"Write outline",E.teal),...row(.605,"Review draft",E.muted),
  check(.216,.425),check(.216,.515),
  C(.216,.605,.016,E.teal,{start:.53}),check(.216,.605,"#ffffff",{start:.55}),
  C(.80,.605,.013,E.teal,{start:.53}),
  R(.50,.71,.70,.025,"#dfe9e7",12),R(.384,.71,.468,.025,E.teal,12,{end:.53}),
  R(.50,.71,.70,.025,E.teal,12,{start:.54}),
  T("2 of 3 tasks ready",.18,.755,.64,.03,.027,E.muted,"600","left",{end:.53}),
  T("3 of 3 tasks ready",.18,.755,.64,.03,.027,E.teal,"700","left",{start:.54}),
  cursor(.80,.605,[{t:0,x:.88,y:.77,opacity:0},{t:.15,x:.88,y:.77,opacity:1},{t:.44,x:.80,y:.605,opacity:1},{t:.49,scale:.82},{t:.54,scale:1},{t:.80,x:.88,y:.70,opacity:1},{t:1,opacity:0}]),
  C(.80,.605,.038,E.teal,{keys:[{t:0,opacity:0,scale:.3},{t:.48,opacity:0,scale:.3},{t:.52,opacity:.22,scale:.5},{t:.65,opacity:0,scale:1.6},{t:1,opacity:0,scale:1.6}]}),
  T("Less deciding. More doing.",.09,.90,.82,.06,.045,E.ink,"700","left",entry(.90,.64,.79))
 ]};
 if(style==="App Promos")return {duration:4,background:"#263c42",backgroundGradient:["#263c42","#12272c"],layers:[
  T("TODAY / DAILY PLANNER",.09,.075,.82,.04,.031,"#b7d9d0","600"),
  T("A calmer day.",.09,.155,.82,.08,.105,"#f4f9f7","800","left",entry(.155,0,.15)),
  R(.515,.552,.695,.59,"#102026",32,{opacity:.7,shadowColor:"#0d181c",shadowBlur:32,shadowOffsetY:12}),
  R(.50,.538,.695,.59,"#0e1c21",30),
  R(.50,.538,.645,.565,"#f7faf7",24),
  R(.50,.275,.16,.012,"#0e1c21",8),
  T("Today",.23,.33,.46,.055,.069,E.ink,"800"),
  T("YOUR LIST",.23,.375,.44,.033,.031,E.muted,"600"),
  R(.50,.43,.52,.076,"#ffffff",10),C(.275,.43,.016,"#dfe8e3"),T("Buy fruit",.32,.43,.36,.043,.041,E.ink,"600"),
  R(.50,.524,.52,.076,"#e9f4ec",10),C(.275,.524,.016,"#dfe8e3"),T("Read a chapter",.32,.524,.36,.043,.037,E.ink,"600"),
  R(.50,.625,.52,.076,E.mint,10),C(.275,.625,.016,E.teal),T("Add a task",.32,.625,.36,.043,.04,E.teal,"700"),
  R(.50,.72,.52,.065,E.teal,12),T("MARK DONE",.50,.72,.48,.04,.036,"#ffffff","700","center",{end:.57}),
  R(.50,.72,.52,.065,"#cbead9",12,{start:.58}),T("COMPLETED ✓",.50,.72,.48,.04,.036,E.teal,"700","center",{start:.58}),
  T("Keep one simple list.",.09,.91,.82,.056,.046,"#b7d9d0","700","left",entry(.91,.64,.82)),
  cursor(.50,.72,[{t:0,x:.76,y:.81,opacity:0},{t:.24,x:.76,y:.81,opacity:1},{t:.48,x:.50,y:.72,opacity:1},{t:.53,scale:.82},{t:.58,scale:1},{t:1,opacity:0}]),
  C(.50,.72,.044,"#ffffff",{keys:[{t:0,opacity:0,scale:.3},{t:.51,opacity:0,scale:.3},{t:.56,opacity:.26,scale:.5},{t:.69,opacity:0,scale:1.7},{t:1,opacity:0,scale:1.7}]}),
  C(.275,.524,.016,E.teal,{start:.58}),check(.275,.524,"#ffffff",{start:.61})
 ]};
 throw Error("Unknown demonstration style");
}
module.exports={makeMotionDemo};
