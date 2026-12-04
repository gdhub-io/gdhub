// Runs in Chromium after navigation. Prefer the site's content landmarks over its menus.
export function pageContentReady() {
	const visible = (el) => el.checkVisibility({ visibilityProperty: true }) && el.getClientRects().length > 0
	const landmarks = [...document.querySelectorAll('main, [role="main"], article')].filter(visible)
	const chrome = 'nav, footer, [role="navigation"], [role="banner"], [role="contentinfo"], [role="status"], [role="progressbar"], [aria-busy="true"], [aria-hidden="true"], script, style, template'
	for (const root of landmarks.length ? landmarks : [document.body]) {
		if (!root || root.closest(chrome)) continue
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
		while (walker.nextNode()) {
			const text = walker.currentNode.textContent.trim()
			const el = walker.currentNode.parentElement
			if (!text || /^(loading|please wait|загрузка|подождите)[\s.…!]*$/i.test(text)) continue
			if (el.closest(chrome) || (!landmarks.length && el.closest('header')) || !visible(el)) continue
			return true
		}
		for (const el of root.querySelectorAll('img, svg, canvas, video')) {
			if (!visible(el) || el.closest(chrome) || (!landmarks.length && el.closest('header'))) continue
			const box = el.getBoundingClientRect()
			if (box.width < 32 || box.height < 32) continue
			if (el.tagName === 'IMG' && !(el.complete && el.naturalWidth)) continue
			if (el.tagName === 'VIDEO' && el.readyState < 2) continue
			return true
		}
	}
	return false
}
