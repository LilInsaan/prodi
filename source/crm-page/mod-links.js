// ---------------------------------------------------------------------------------------------- links open when clicked (mod-links)
// The editor is set not to open links itself (openOnClick off), so a link in a Scratchbook page or a task note did nothing. A click on a
// link opens it in the browser (main.js allows only https, http and mailto and never navigates the app window); a drag that selects text
// across a link, or a click with Shift or Alt held, only edits. Command click always opens.
if (typeof window !== "undefined" && !window.location.search.includes("surface=")) {
  document.addEventListener("click", (event) => {
    if (event.button !== 0 || event.shiftKey || event.altKey || event.defaultPrevented) return;
    const link = event.target && event.target.closest ? event.target.closest(".ProseMirror a[href]") : null;
    if (!link) return;
    const sel = window.getSelection();
    if (!event.metaKey && !event.ctrlKey && sel && !sel.isCollapsed) return;
    const href = link.getAttribute("href") || "";
    if (!/^(https?:|mailto:)/i.test(href)) return;
    event.preventDefault();
    window.open(href, "_blank", "noopener");
  });
}
