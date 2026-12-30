# The page tells the main process when it listens for menu actions. Before, a prodi:// link that opened the app was sent when the
# page had loaded, a moment before the page listened, so the task in it was lost without a word.


def apply(s, hook_fn):
    def hook(s, old, new, label):
        if new in s:
            return s
        assert s.count(old) == 1, 'zfix_main %s: %d matches' % (label, s.count(old))
        return s.replace(old, new)

    s = hook(s, 'Ce==null||Ce.onMenu(WL),()=>{', 'Ce==null||(Ce.onMenu(WL),Ce.command("page:ready")),()=>{', 'menu listener ready')
    return s
