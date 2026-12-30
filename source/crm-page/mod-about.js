// ---------------------------------------------------------------------------------------------- About: credit block
// The credit line in Settings, About Prodi: one line, "Made with ❤️ by Adam AlMajd" (the name links to his LinkedIn page), and, once there is one, the source repository.
// The only web addresses this block opens are the two below. The owner's LinkedIn page is fixed; the repository stays empty until it is
// public (an empty value hides its row). Links open in the default browser through the page's normal external path (window.open, which
// main.js turns into shell.openExternal for https only); the window itself never navigates.
const prodiAboutLinkedIn = "https://www.linkedin.com/in/adamsliprofile/";
const prodiAboutRepoUrl = ""; // for example "https://github.com/<owner>/prodi"; keep it in this one place

// Opens one of the two allowed addresses in the default browser. Anything else is refused.
function prodiAboutOpen(url) {
  const allowed = [prodiAboutLinkedIn, prodiAboutRepoUrl].filter(Boolean);
  if (typeof url !== "string" || !/^https:\/\//.test(url) || !allowed.includes(url)) return false;
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}

function prodiAboutLink(url, label) {
  return p.jsx("a", {
    className: "ab-link", href: url, target: "_blank", rel: "noopener noreferrer",
    onClick: (event) => { event.preventDefault(); prodiAboutOpen(url); },
    children: label,
  });
}

// The rows of the credit block (the Settings page puts them in its "about-by" section, before Privacy).
function prodiAboutRows() {
  const name = "Adam AlMajd";
  const marker = "\u0001";
  const [before, after] = x("Made with ❤️ by {name}", { name: marker }).split(marker);
  const rows = [
    p.jsx(prodiSxRow, { id: "about-maker", title: p.jsxs("span", { className: "ab-line", children: [before, prodiAboutLink(prodiAboutLinkedIn, name), after] }), hint: x("Part of Lil Insaan Initiative") }, "maker"),
  ];
  if (prodiAboutRepoUrl) rows.push(p.jsx(prodiSxRow, { id: "about-source", title: x("Source code"), hint: prodiAboutRepoUrl.replace(/^https:\/\//, ""), control: p.jsx("a", { className: "sx-link accent", href: prodiAboutRepoUrl, target: "_blank", rel: "noopener noreferrer", onClick: (event) => { event.preventDefault(); prodiAboutOpen(prodiAboutRepoUrl); }, children: x("Open") }) }, "source"));
  return rows;
}
