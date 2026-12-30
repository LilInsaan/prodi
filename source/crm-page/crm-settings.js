// ================================================================================================ CRM in Settings
// Everything that shapes the CRM lives here, in Prodi's Settings, next to Rewards and the Focus timer.

function prodiCrmChoices({ info, field, title, hint }) {
  const [label, setLabel] = L.useState("");
  const def = info.fields.contacts.find((item) => item.key === field);
  const custom = def.options.filter((option) => String(option.value).startsWith("c_"));
  const builtIn = def.options.filter((option) => !String(option.value).startsWith("c_"));
  const add = async (event) => {
    event.preventDefault();
    try { await prodiCrm("addOption", field, label); setLabel(""); } catch (error) { Ne(error.message); }
  };
  return prodiSxH(prodiSxSection, { id: "crm-" + field, title, hint, keepHead: true, children: [
    prodiSxH(prodiSxRow, { key: "built", title: x("Already there"), hint: builtIn.map((option) => x("crm@@" + option.label)).join(prodiCrmSep()) }),
    ...custom.map((option) => prodiSxH(prodiSxRow, { key: option.value, title: option.label, control: prodiSxH(prodiSxIconButton, { icon: "x", label: x("Remove {name}", { name: option.label }), onClick: () => prodiCrm("removeOption", field, option.value).catch((error) => Ne(error.message)) }) })),
    prodiSxH(prodiSxRow, { key: "add", title: x("Add your own"), control: prodiSxH("form", { className: "crm-inline", onSubmit: add }, prodiSxH("input", { className: "crm-input crm-quota-input", value: label, placeholder: x("Name"), "aria-label": x("Name"), maxLength: 40, onChange: (event) => setLabel(event.target.value) }), prodiSxH(prodiSxButton, { label: x("Add"), onClick: add, disabled: !label.trim() })) }),
  ] });
}

function prodiCrmSettings({ settings }) {
  const state = prodiCrmQuery("state", []);
  const info = state.data;
  const [which, setWhich] = L.useState(null);
  const [name, setName] = L.useState("");
  const [email, setEmail] = L.useState("");
  if (!prodiCrmAvailable()) return prodiSxH(prodiSxPage, { title: x("CRM"), desc: x("Pipelines, owners, fields and the lists you choose from."), children: prodiSxH("p", { className: "sx-hint" }, x("The CRM works in the Mac app.")) });
  if (!info) return prodiSxH(prodiSxPage, { title: x("CRM"), children: null });
  const pipelines = info.pipelines;
  const current = which === "new" ? null : pipelines.find((item) => item.id === which) || pipelines[0];
  const mine = info.users.find((user) => user.id === info.me);
  const others = info.users.filter((user) => user.id !== info.me);
  const quota = (user) => prodiSxH("input", { key: user.id, className: "crm-input crm-quota-input", inputMode: "numeric", defaultValue: user.quota ? String(user.quota) : "", placeholder: x("Monthly target"), "aria-label": x("Monthly target for {name}", { name: user.name }), onBlur: (event) => { const value = event.target.value.replace(/[^0-9.]/g, ""); if (String(value) !== String(user.quota || "")) prodiCrm("updateQuota", user.id, value ? Number(value) : null).catch((error) => Ne(error.message)); } });
  const addMate = async (event) => {
    event.preventDefault();
    try { await prodiCrm("addUser", { name, email }); setName(""); setEmail(""); } catch (error) { Ne(error.message); }
  };
  const download = async (object) => {
    try { const result = await prodiCrm("exportCsv", object, {}); prodiCrmDownload("Prodi " + object + " " + ve() + ".csv", result.text); Ne(prodiCrmCount(result.count, "Exported 1 record", "Exported {count} records")); } catch (error) { Ne(error.message); }
  };
  const openImport = (object) => { cn({ kind: "view", view: "crm" }); xe({ dialog: null, settingsTab: null }); prodiCrmGo({ record: null, tab: object, sheet: { kind: "import", object } }); };
  return prodiSxH(prodiSxPage, { title: x("CRM"), desc: x("Pipelines, owners, fields and the lists you choose from."), children: prodiSxH("div", { className: "crm-sx-page" },
    prodiSxH(prodiSxSection, { id: "crm-basics", title: x("Money and deals"), children: [
      prodiSxH(prodiSxRow, { key: "cur", id: "crm-currency", title: x("Currency"), hint: x("Used for new deals and for totals."), control: prodiCrmH(prodiCrmPick, { value: info.currency, onChange: (code) => prodiCrm("setCurrency", code).catch((error) => Ne(error.message)), label: x("Currency"), options: prodiCrmCurrencyOptions() }) }),
      mine ? prodiSxH(prodiSxRow, { key: "target", id: "crm-target", title: x("Your monthly target"), hint: x("What you aim to win each month. The Overview shows progress against it."), control: quota(mine) }) : null,
      prodiSxH(prodiSxRow, { key: "quiet", id: "crm-quiet", title: x("Deals go quiet after"), hint: x("An open deal with no activity or stage change for this long shows on the Overview and on the board."), control: prodiCrmH(prodiCrmPick, { value: info.stale_days, onChange: (days) => prodiCrm("setStaleDays", days).catch((error) => Ne(error.message)), label: x("Deals go quiet after"), options: [7, 14, 21, 30, 60].map((days) => ({ value: days, label: x("{count} days", { count: days }) })) }) }),
    ] }),
    prodiSxH(prodiSxSection, { id: "crm-pipelines", title: x("Pipelines and stages"), hint: x("The steps a deal goes through, in order. The chance is how likely a deal at that step is to close."), keepHead: true, children: [] }),
    prodiSxH("div", { className: "crm-sx-block" },
      prodiSxH("div", { className: "crm-tools" },
        pipelines.length > 1 ? prodiCrmH(prodiCrmPick, { value: current ? current.id : null, onChange: setWhich, label: x("Pipeline"), placeholder: x("New pipeline"), options: pipelines.map((item) => ({ value: item.id, label: item.name })) }) : null,
        which === "new" ? null : prodiSxH("button", { type: "button", className: "tv-action bordered", onClick: () => setWhich("new") }, prodiIcon("plus", 14), prodiSxH("span", null, x("New pipeline")))),
      prodiSxH(prodiCrmPipelineEditor, { key: which === "new" ? "new" : current && current.id, pipeline: current, onSaved: (id) => setWhich(id), onRemoved: () => setWhich(null), canRemove: pipelines.length > 1, bare: !0 })),
    prodiSxH(prodiSxSection, { id: "crm-people", title: x("People who own records"), hint: x("You are the owner of everything you add. Add a teammate to give them contacts, companies and deals; their name then shows as Owner. Everyone uses this Mac."), keepHead: true, children: [
      prodiSxH(prodiSxRow, { key: "me", title: (settings.profileName || (mine && mine.name) || x("You")) + " (" + x("you") + ")", hint: x("From your Prodi profile"), control: prodiSxH(prodiSxButton, { label: x("Edit profile"), onClick: () => xe({ settingsTab: "Profile" }) }) }),
      ...others.map((user) => prodiSxH(prodiSxRow, { key: user.id, title: user.name, hint: user.email || "", control: prodiSxH("span", { className: "crm-inline" }, quota(user), prodiSxH(prodiSxIconButton, { icon: "x", label: x("Remove {name}", { name: user.name }), onClick: () => prodiCrm("removeUser", user.id, info.me).then(() => Ne(x("Removed {name}. Their records are now yours.", { name: user.name })), (error) => Ne(error.message)) })) })),
      prodiSxH(prodiSxRow, { key: "add", title: x("Add a teammate"), control: prodiSxH("form", { className: "crm-inline", onSubmit: addMate }, prodiSxH("input", { className: "crm-input crm-quota-input", value: name, placeholder: x("Name"), "aria-label": x("Name"), onChange: (event) => setName(event.target.value) }), prodiSxH("input", { className: "crm-input crm-quota-input", value: email, placeholder: x("Email"), "aria-label": x("Email"), onChange: (event) => setEmail(event.target.value) }), prodiSxH(prodiSxButton, { label: x("Add"), onClick: addMate, disabled: !name.trim() })) }),
    ] }),
    prodiSxH(prodiCrmChoices, { info, field: "source", title: x("Where you met people"), hint: x("The choices for Where we met on a contact.") }),
    prodiSxH(prodiCrmChoices, { info, field: "relationship", title: x("Who people are"), hint: x("The choices for Who they are on a contact.") }),
    prodiSxH(prodiSxSection, { id: "crm-fields", title: x("Your own fields"), hint: x("Fields you add show in About on every record of that kind, and Spark can fill them."), keepHead: true, children: [] }),
    prodiSxH("div", { className: "crm-sx-block" }, prodiSxH(prodiCrmProperties2, { info, bare: !0 })),
    prodiSxH(prodiSxSection, { id: "crm-data", title: x("Your CRM data"), children: [
      prodiSxH(prodiSxRow, { key: "ex1", title: x("Export contacts"), hint: x("Every contact as a spreadsheet file"), control: prodiSxH(prodiSxButton, { label: x("Export"), onClick: () => download("contacts") }) }),
      prodiSxH(prodiSxRow, { key: "ex2", title: x("Export companies"), control: prodiSxH(prodiSxButton, { label: x("Export"), onClick: () => download("companies") }) }),
      prodiSxH(prodiSxRow, { key: "ex3", title: x("Export deals"), control: prodiSxH(prodiSxButton, { label: x("Export"), onClick: () => download("deals") }) }),
      prodiSxH(prodiSxRow, { key: "im", title: x("Import contacts"), hint: x("From HubSpot, Salesforce, Google Contacts or a spreadsheet"), control: prodiSxH(prodiSxButton, { label: x("Import"), onClick: () => openImport("contacts") }) }),
      prodiSxH(prodiSxRow, { key: "del", title: x("Deleted records"), hint: x("Wait in Recently deleted for 30 days, then go for good. Restore them from the Contacts, Companies or Deals list.") }),
      prodiSxH(prodiSxRow, { key: "bk", title: x("Backup"), hint: x("A copy of the CRM is saved every day in the Backups folder, and the last 14 are kept.") }),
    ] }),
    prodiSxH(prodiSxSection, { id: "crm-spark", title: x("Spark and the CRM"), children: [
      prodiSxH(prodiSxRow, { key: "sp", title: x("What Spark may do"), hint: x("Spark can read the CRM and add people, deals and notes. It never deletes anything. Choose when it asks you first in Safety."), control: prodiSxH(prodiSxButton, { label: x("Open Safety"), onClick: () => xe({ settingsTab: "Safety" }) }) }),
    ] }),
  ) });
}
