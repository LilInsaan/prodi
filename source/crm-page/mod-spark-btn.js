// Spark has a button of its own in the title bar (next to the timer): one press opens Spark beside the page you are on, the same panel as
// "Ask Spark about this page", and the same button closes it. It used to sit behind the "..." menu of a page. The old right-hand Spark
// column is gone: a document that still remembers it shows no column (the layout fix is in hooks_spark.py).
function prodiSparkTitleButton() {
  const g6 = prodiUseG6();
  et(); // before the early return: a hook after it crashes the page when the Spark page opens (React error 300)
  // On the Spark page itself there is nothing to open.
  if (g6.spark) return null;
  const open = prodiSparkDockHere(g6);
  const label = open ? x("Close Spark") : x("Spark");
  return p.jsx("button", {
    type: "button", className: "tb-icon tb-spark" + (open ? " on" : ""), "aria-label": label, title: label, "aria-pressed": open,
    onClick: () => { if (open) prodiG6Set({ sparkDock: null }); else prodiSparkDockOpen("", !1); },
    children: prodiSparkIcon(18),
  });
}
