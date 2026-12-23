// Scroll reveals and the loading screen are lifted by script; without it they would hide
// the page, and the download links with it.
export function NoScript() {
  return (
    <noscript>
      <style>{`[data-reveal]{opacity:1!important;transform:none!important}[data-w]>span{transform:none!important}[data-loader]{display:none!important}`}</style>
    </noscript>
  );
}
