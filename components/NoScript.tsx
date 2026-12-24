// The loading screen, the scroll reveals, the hero intro, the counters, meters and phone menu are all
// driven by script. Without it the page has to stand still and complete.
const CSS = `
[data-loader]{display:none!important}
[data-reveal]{opacity:1!important;transform:none!important}
[data-w]>span,[data-hero-line]{transform:none!important}
[data-hero-fx]{opacity:1!important}
[data-meter]{width:var(--meter)!important}
[data-panel]:has([data-eq]){display:none!important}
bdi>[data-count]{font-size:0}
bdi>[data-count]::after{content:attr(data-count);font-size:clamp(34px,5vw,54px)}
@media (max-width:900px){
[data-burger]{display:none!important}
[data-nav]{flex-wrap:wrap;row-gap:8px}
[data-navlinks]{display:flex!important;order:1;width:100%;overflow-x:auto}
[data-nav-indicator]{display:none}
}
`;

export function NoScript() {
  return (
    <noscript>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </noscript>
  );
}
