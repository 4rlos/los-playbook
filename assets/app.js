/* Playbook shared code: storage, helpers, nav. Every page loads this first. */
var PB = (function(){
  "use strict";
  var KEY = "playbook-v2";
  var DAYS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

  function blank(){
    return { assignments:[], trips:[], classes:[], income:[], cats:[], tx:[], canvas:{ feedUrl:"", lastSync:null, includeEvents:false } };
  }
  function load(){
    try{
      var raw = localStorage.getItem(KEY);
      if(raw){ var s = JSON.parse(raw); var b = blank(); for(var k in b){ if(s[k]===undefined) s[k]=b[k]; } return s; }
    }catch(e){}
    return blank();
  }
  var state = load();
  function save(){ try{ localStorage.setItem(KEY, JSON.stringify(state)); }catch(e){} }
  function replace(s){ var b=blank(); for(var k in b){ state[k] = (s && s[k]!==undefined) ? s[k] : b[k]; } save(); }

  // ---------- helpers ----------
  function uid(){ return Math.random().toString(36).slice(2,10); }
  function pad(n){ return (n<10?"0":"")+n; }
  function iso(d){ return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate()); }
  function parseISO(s){ var p=s.split("-"); return new Date(+p[0],+p[1]-1,+p[2]); }
  function addDays(d,n){ var x=new Date(d); x.setDate(x.getDate()+n); return x; }
  function today(){ var t=new Date(); t.setHours(0,0,0,0); return t; }
  function todayISO(){ return iso(today()); }
  function daysUntil(s){ return Math.round((parseISO(s)-today())/86400000); }
  function mins(t){ if(!t) return 0; var p=t.split(":"); return (+p[0])*60+(+p[1]); }
  function money(n){ return (+n||0).toLocaleString("en-US",{style:"currency",currency:"USD"}); }
  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c];}); }
  function fmtDate(s){ return parseISO(s).toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"}); }
  function fmtTime(t){ if(!t) return ""; var m=mins(t),h=Math.floor(m/60),mm=m%60,ap=h>=12?"pm":"am"; h=h%12||12; return h+(mm?":"+pad(mm):"")+ap; }
  function weekdayIdx(d){ return (d.getDay()+6)%7; } // Mon = 0
  function $(id){ return document.getElementById(id); }

  function dueBadge(a){
    if(a.done) return '<span class="pill good">done</span>';
    var d = daysUntil(a.due);
    if(d<0) return '<span class="pill bad">overdue</span>';
    if(d===0) return '<span class="pill bad">due today</span>';
    if(d===1) return '<span class="pill warn">tomorrow</span>';
    if(d<=3) return '<span class="pill warn">'+d+' days</span>';
    return '<span class="pill">'+d+' days</span>';
  }

  // ---------- travel logic ----------
  function tripStart(t){ var d=parseISO(t.depart); var m=mins(t.departTime||"00:00"); d.setMinutes(m); return d; }
  function tripEnd(t){ var d=parseISO(t.ret); var m=t.retTime?mins(t.retTime):(23*60+59); d.setMinutes(m); return d; }
  function tripOn(dateStr){
    for(var i=0;i<state.trips.length;i++){ var t=state.trips[i]; if(dateStr>=t.depart && dateStr<=t.ret) return t; }
    return null;
  }
  function missedClasses(t){
    var out=[], s=tripStart(t), e=tripEnd(t), d=parseISO(t.depart), end=parseISO(t.ret);
    while(d<=end){
      var wd=weekdayIdx(d);
      state.classes.forEach(function(c){
        if((c.days||[]).indexOf(wd)<0) return;
        var cs=new Date(d); cs.setMinutes(mins(c.start));
        var ce=new Date(d); ce.setMinutes(mins(c.end));
        if(cs<e && ce>s) out.push({cls:c, date:iso(d)});
      });
      d=addDays(d,1);
    }
    return out;
  }
  function dueDuringTrip(t){
    return state.assignments.filter(function(a){ return !a.done && a.due>=t.depart && a.due<=t.ret; });
  }

  // ---------- budget logic ----------
  function incomeTotal(){ return state.income.reduce(function(a,b){return a+(+b.amount||0);},0); }
  function monthTx(month){ return state.tx.filter(function(t){ return t.date.slice(0,7)===month; }); }
  function spent(month, catId){ return monthTx(month).filter(function(t){ return !catId || t.cat===catId; }).reduce(function(a,b){return a+(+b.amount||0);},0); }

  // ---------- calendar export (.ics) ----------
  function icsEsc(s){ return String(s||"").replace(/\\/g,"\\\\").replace(/;/g,"\\;").replace(/,/g,"\\,").replace(/\n/g,"\\n"); }
  function icsDay(s){ return s.replace(/-/g,""); }
  function exportICS(){
    var stamp = new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d+/,"");
    var L=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Playbook//Student Athlete//EN","CALSCALE:GREGORIAN"];
    state.assignments.filter(function(a){return !a.done;}).forEach(function(a){
      L.push("BEGIN:VEVENT","UID:pb-"+a.id+"@playbook","DTSTAMP:"+stamp);
      if(a.time){ L.push("DTSTART:"+icsDay(a.due)+"T"+a.time.replace(":","")+"00","DURATION:PT30M"); }
      else { L.push("DTSTART;VALUE=DATE:"+icsDay(a.due),"DTEND;VALUE=DATE:"+icsDay(iso(addDays(parseISO(a.due),1)))); }
      L.push("SUMMARY:"+icsEsc("Due: "+a.title+(a.course?" ("+a.course+")":"")),"END:VEVENT");
    });
    state.trips.forEach(function(t){
      L.push("BEGIN:VEVENT","UID:pb-trip-"+t.id+"@playbook","DTSTAMP:"+stamp,
        "DTSTART;VALUE=DATE:"+icsDay(t.depart),"DTEND;VALUE=DATE:"+icsDay(iso(addDays(parseISO(t.ret),1))),
        "SUMMARY:"+icsEsc("Team travel: "+t.name), "LOCATION:"+icsEsc(t.location||""), "END:VEVENT");
    });
    L.push("END:VCALENDAR");
    download("playbook-calendar.ics", L.join("\r\n"), "text/calendar");
  }
  function download(name, text, type){
    var blob=new Blob([text],{type:type||"text/plain"}), a=document.createElement("a");
    a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(a.href); },1000);
  }

  // ---------- toast (works where alert() is blocked) ----------
  function toast(msg){
    var t=document.getElementById("pb-toast");
    if(!t){ t=document.createElement("div"); t.id="pb-toast"; t.setAttribute("role","status"); document.body.appendChild(t); }
    t.textContent=msg; t.className="show"; clearTimeout(t._h); t._h=setTimeout(function(){ t.className=""; },3200);
  }

  // ---------- nav ----------
  function nav(){
    var el=$("nav"); if(!el) return;
    var page=document.body.getAttribute("data-page");
    var items=[["home","index.html","Home"],["assignments","assignments.html","Assignments"],["travel","travel.html","Travel"],["budget","budget.html","Budget"]];
    el.innerHTML='<a class="brand" href="index.html" aria-label="Playbook home">'+
      '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 2 35 7v12c0 9.5-6.4 16.4-15 19C11.4 35.4 5 28.5 5 19V7z" fill="#fff"/>'+
      '<path d="M20 6 31 9.6V19c0 7.4-4.8 12.8-11 15-6.2-2.2-11-7.6-11-15V9.6z" fill="#e23d28"/>'+
      '<text x="20" y="25.5" text-anchor="middle" font-family="Barlow Condensed,Arial Narrow,sans-serif" font-weight="700" font-size="14" fill="#fff">PB</text></svg>'+
      '<div><b>Playbook</b><small>For student-athletes</small></div></a>'+
      '<nav class="links">'+items.map(function(i){ return '<a href="'+i[1]+'"'+(i[0]===page?' class="on"':'')+'>'+i[2]+'</a>'; }).join("")+'</nav>';
    // pitch lines in every hero band
    Array.prototype.forEach.call(document.querySelectorAll("svg.lines"), function(s){
      s.setAttribute("viewBox","0 0 1200 420"); s.setAttribute("preserveAspectRatio","xMidYMid slice");
      s.innerHTML='<g fill="none" stroke="#fff" stroke-width="3"><rect x="40" y="30" width="1120" height="360" rx="4"/>'+
        '<line x1="600" y1="30" x2="600" y2="390"/><circle cx="600" cy="210" r="70"/><circle cx="600" cy="210" r="4" fill="#fff"/>'+
        '<rect x="40" y="110" width="150" height="200"/><rect x="40" y="160" width="55" height="100"/><path d="M190 165a60 60 0 0 1 0 90"/>'+
        '<rect x="1010" y="110" width="150" height="200"/><rect x="1105" y="160" width="55" height="100"/><path d="M1010 165a60 60 0 0 0 0 90"/></g>';
    });
  }
  document.addEventListener("DOMContentLoaded", nav);

  return { state:state, save:save, replace:replace, uid:uid, pad:pad, iso:iso, parseISO:parseISO, addDays:addDays, today:today, todayISO:todayISO,
    daysUntil:daysUntil, mins:mins, money:money, esc:esc, fmtDate:fmtDate, fmtTime:fmtTime, weekdayIdx:weekdayIdx, $:$, DAYS:DAYS,
    dueBadge:dueBadge, tripOn:tripOn, missedClasses:missedClasses, dueDuringTrip:dueDuringTrip, tripStart:tripStart,
    incomeTotal:incomeTotal, monthTx:monthTx, spent:spent, exportICS:exportICS, download:download, toast:toast };
})();
