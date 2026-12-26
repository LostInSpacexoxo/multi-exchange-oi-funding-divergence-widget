export const css = `
:host{display:block;container-type:inline-size}
*{box-sizing:border-box}
section{--bg:#fff;--line:#e4e9ed;--sub:#f4f7f9;--ink:#17232e;--muted:#607082;--pos:#007e64;--neg:#c44738;--accent:#5d60cb;--alert:#a4550d;--tint:#fff2dc;
color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:18px;
font:14px/1.35 system-ui,sans-serif;font-variant-numeric:tabular-nums;overflow:hidden;text-align:left}
.dark{color-scheme:dark;--bg:#151a23;--line:#2b3341;--sub:#202734;--ink:#f1f5fb;--muted:#a2aec3;--pos:#51dec1;--neg:#ff8c78;--accent:#9998ff;--alert:#ffcb77;--tint:#392d21}
header,footer,.line,.summary,.controls,.badge,.value{display:flex;align-items:center}
header,footer{justify-content:space-between;padding:15px 22px;gap:8px}
header{border-bottom:1px solid var(--line)}
h2{font-size:16px;letter-spacing:-.4px;margin:0;font-weight:650}
.controls{gap:9px}
button,select{background:var(--sub);color:inherit;border:1px solid var(--line);border-radius:8px;font:600 13px system-ui;height:32px;cursor:pointer;padding:0 8px}
button{display:grid;place-items:center;width:32px;padding:0}
button:hover,select:hover{border-color:var(--accent)}
.summary{padding:22px;justify-content:space-around;gap:16px}
.gauge{text-align:center;width:180px;flex-shrink:0;position:relative}
.gauge svg{width:100%;display:block}
.gauge strong{position:absolute;bottom:15px;left:0;right:0;font-size:17px;text-transform:capitalize;letter-spacing:-.4px}
.ends{display:flex;justify-content:space-between;font-size:11px;color:var(--muted);padding:0 7px}
.metrics{flex:1;display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.metric{padding-left:16px;border-left:1px solid var(--line)}
.metric strong{display:block;font-size:clamp(17px,2.9cqw,25px);letter-spacing:-.7px;line-height:1.75}
small,footer,.head{color:var(--muted);font-size:12px}
.up{color:var(--pos)}.down{color:var(--neg)}
.line{display:grid;grid-template-columns:1.15fr 1.65fr 1.5fr .76fr;gap:18px;padding:10px 22px;border-top:1px solid var(--line);font-size:13px}
.line:hover{background:var(--sub)}
.head{background:var(--sub);font-weight:550;font-size:12px}
.line>*:last-child{text-align:right}
.name{font-weight:600;display:flex;gap:8px;align-items:center}
.dot{width:8px;height:8px;border-radius:50%;background:var(--accent);flex-shrink:0}
.value{gap:10px;justify-content:space-between}
.value span{min-width:66px;text-align:right}
.share span{min-width:43px}
.track{background:var(--line);height:6px;border-radius:4px;flex:1;position:relative;display:block}
.track i{position:absolute;top:0;bottom:0;background:currentColor;border-radius:4px}
.rate .track:after{content:'';position:absolute;top:-3px;bottom:-3px;left:50%;border-left:1px solid var(--muted)}
.share i{color:var(--accent)}
.warning{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 22px;background:var(--tint);color:var(--alert);font-size:12px}
.badge{font-size:11px;font-weight:600;padding:2px 6px;border-radius:5px;background:var(--alert);color:var(--bg);text-transform:capitalize}
footer{border-top:1px solid var(--line);flex-wrap:wrap;font-size:11px}
.compact .line{padding-block:6px}
.compact .summary{padding-block:12px}
.compact .gauge{width:147px}
.compact .gauge strong{font-size:14px}
@container(max-width:640px){
 .summary{gap:14px}.metrics{grid-template-columns:1fr 1fr}.metric{padding-left:10px}
 .metric:last-child{grid-column:span 2}.metric strong{line-height:1.4}.metric small:last-child{display:none}
 .gauge{width:155px}.line{gap:10px;grid-template-columns:1fr 1.25fr 1fr .65fr}
 header,footer,.summary,.line,.warning{padding-inline:13px}
 .value{gap:5px}.name{gap:5px}
}
@container(max-width:510px){
 h2{font-size:14px}.controls{gap:4px}.dot{display:none}
 .line{font-size:12px;grid-template-columns:1fr 1fr .9fr .64fr;gap:8px}
 .head{font-size:11px}.track{width:100%;flex:auto;height:4px}
 .value{flex-direction:column-reverse;align-items:end}.value span{min-width:0}
 .head .value{display:block;text-align:right}
 .metrics{grid-template-columns:1fr;gap:7px}.metric:last-child{grid-column:auto}
 .metric{display:flex;flex-direction:column;align-items:flex-end;border:none;padding:0}
 .metric strong{font-size:16px}.metric small{font-size:11px}
 .gauge{width:49%}.gauge strong{font-size:14px}
}
@container(max-width:360px){.line{grid-template-columns:1fr 1fr 1fr}.line>*:last-child{display:none}.gauge strong{font-size:12px}select{font-size:11px;padding:0 2px}}
`
