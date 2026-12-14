"""Bring existing Task descriptions and Task comments to GitHub-only formatting.

The Task editor now offers only what GitHub renders (frontend
create-project/description-extensions.ts, ``githubExtensions``). Older Task
content may still hold formatting it no longer reads, so each value is rewritten
once, the way the editor would show it:

- ``<u>`` becomes ``<ins>``, GitHub's underline;
- a coloured highlight becomes a plain ``<mark>``;
- columns become their blocks, one after another;
- colour, font, size, line height, indent, alignment and direction styles go;
- the package's callouts become alerts when their type is one, else quotes.

Rows are written with ``db.set_value`` and no ``modified`` change, so no Task or
Comment hook runs: nothing is queued for GitHub. Most of what this removes
never reached GitHub (setu.github.convert drops it), so the Markdown is the
same. A callout did not reach GitHub either; its alert is sent with the next
edit. A value that already holds only GitHub formatting is left as it is, so
running this again changes nothing.
"""

import frappe
from bs4 import BeautifulSoup, Tag

# Styles the Task editor no longer writes. Anything else in a style stays.
DROPPED_STYLES = frozenset(
	{
		"color",
		"background",
		"background-color",
		"font-family",
		"font-size",
		"line-height",
		"text-align",
		"text-indent",
		"margin-left",
		"padding-left",
	}
)
ALERT_TYPES = frozenset({"note", "tip", "important", "warning", "caution"})
# Only blocks the editor's alignment, indent and direction controls wrote on.
FORMATTED_BLOCKS = ("p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "td", "th", "div")


def execute() -> None:
	for name, description in frappe.get_all(
		"Task", filters={"description": ("is", "set")}, fields=["name", "description"], as_list=True
	):
		updated = github_formatting(description)
		if updated != description:
			frappe.db.set_value("Task", name, "description", updated, update_modified=False)
	for name, content in frappe.get_all(
		"Comment",
		filters={"reference_doctype": "Task", "comment_type": "Comment", "content": ("is", "set")},
		fields=["name", "content"],
		as_list=True,
	):
		updated = github_formatting(content)
		if updated != content:
			frappe.db.set_value("Comment", name, "content", updated, update_modified=False)


def github_formatting(html: str) -> str:
	"""``html`` with only what the Task editor's GitHub formatting holds."""
	if not html or "<" not in html:
		return html
	soup = BeautifulSoup(html, "html.parser")
	changed = False
	for underline in soup.find_all("u"):
		if isinstance(underline, Tag):
			underline.name = "ins"
			changed = True
	for highlight in soup.find_all("mark"):
		if isinstance(highlight, Tag) and (highlight.has_attr("style") or highlight.has_attr("data-color")):
			highlight.attrs = {}
			changed = True
	for columns in soup.select("div.columns"):
		if isinstance(columns, Tag):
			for column in columns.find_all("div", class_="column", recursive=False):
				if isinstance(column, Tag):
					column.unwrap()
			columns.unwrap()
			changed = True
	for callout in soup.select("div.callout"):
		if isinstance(callout, Tag):
			replace_callout(soup, callout)
			changed = True
	for tag in soup.find_all(True):
		# An image's wrapper holds the Image node's own alignment.
		if isinstance(tag, Tag) and "image" not in (tag.get("class") or []) and drop_styles(tag):
			changed = True
			# A span left with no style or class was only colour or font.
			if tag.name == "span" and not tag.attrs:
				tag.unwrap()
	return str(soup) if changed else html


def replace_callout(soup: BeautifulSoup, callout: Tag) -> None:
	kind = str(callout.get("type") or callout.get("data-type") or "").strip().lower()
	quote = soup.new_tag("blockquote")
	if kind in ALERT_TYPES:
		quote["data-alert"] = kind
	for text in (callout.get("title"), callout.get("body")):
		if isinstance(text, str) and text.strip():
			paragraph = soup.new_tag("p")
			paragraph.string = text.strip()
			quote.append(paragraph)
	for child in list(callout.children):
		quote.append(child.extract())
	if not quote.contents:
		quote.append(soup.new_tag("p"))
	callout.replace_with(quote)


def drop_styles(tag: Tag) -> bool:
	changed = False
	style = tag.get("style")
	if isinstance(style, str):
		kept = [
			declaration.strip()
			for declaration in style.split(";")
			if declaration.strip() and declaration.partition(":")[0].strip().lower() not in DROPPED_STYLES
		]
		if kept:
			value = "; ".join(kept)
			if value != style:
				tag["style"] = value
				changed = True
		else:
			del tag["style"]
			changed = True
	if tag.name in FORMATTED_BLOCKS:
		for attribute in ("dir", "data-indent"):
			if tag.has_attr(attribute):
				del tag[attribute]
				changed = True
	classes = tag.get("class")
	if isinstance(classes, list):
		kept_classes = [name for name in classes if not name.startswith(("ql-align-", "ql-indent-"))]
		if kept_classes != classes:
			if kept_classes:
				tag["class"] = " ".join(kept_classes)
			else:
				del tag["class"]
			changed = True
	return changed
