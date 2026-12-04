// Runs in the page. Fibery displays the record fields before mounting its rich-text content.
export function fiberyDocumentReady() {
	for (const editor of document.querySelectorAll('[data-testid="rich-text"]')) {
		if (!editor.checkVisibility({ visibilityProperty: true }) || !editor.getClientRects().length) continue
		if (editor.innerText.replace(/\u200b/g, '').trim()) return true
		for (const image of editor.querySelectorAll('img')) {
			if (image.complete && image.naturalWidth > 0 && image.checkVisibility({ visibilityProperty: true })) return true
		}
	}
	return false
}
