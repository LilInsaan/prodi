# Names the look (mod-zlook.css) needs on the page: which view a sidebar row opens, and which status a pill shows.
def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    hook('className: "category-main", "aria-current"', 'className: "category-main", "data-cat": row.id, "aria-current"', 'sidebar row name')
    hook('className: "hm-status", style: { "--st": statusInfo.color }', 'className: "hm-status", "data-st": statusInfo.id, style: { "--st": statusInfo.color }', 'status pill name')
    return s
