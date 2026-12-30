"""GitHub Markdown ↔ Envision Task HTML, for Task descriptions and Task comments.

Only Tasks sync with GitHub, and the Task editor offers only what GitHub renders
(frontend/src/components/create-project/description-extensions.ts,
``githubExtensions``), so this is the one converter for Issue bodies and Issue
comments. docs/github-description-fidelity.md is the contract. In short:

- ``markdown_to_html`` renders Markdown the way GitHub shows it in an Issue
  (CommonMark plus tables, strikethrough, task lists, alerts, footnotes and
  math; a newline is a line break) into the markup the Task editor writes, then
  through Frappe's sanitizer. Raw HTML is rebuilt from an allowlist of the tags
  and attributes the editor holds (details, summary, ins, mark, sub, sup, kbd,
  br, img, …); tags GitHub would strip are dropped, and the rest is reported.
  HTML comments, which GitHub hides, are dropped and reported.
- ``html_to_markdown`` has markdownify write the editor's markup as GitHub
  Markdown, with raw HTML for what Markdown has no syntax for (``<ins>``,
  ``<mark>``, ``<kbd>``, ``<details>``, sized images). Before that it reports
  formatting GitHub cannot show and takes out addresses GitHub readers cannot
  open. By default it renders the Markdown back to detect changes in escaping
  or nesting. Outbound sync skips this diagnostic, not the safety checks.
- Both report what they could not carry as ``dropped`` codes. ``lossy`` is set
  when one of them changes what a reader sees. ``blocks_edit`` says whether an
  inbound copy must only be edited on GitHub.
- ``issue_body`` adds the optional integration marker and says whether the
  body differs from GitHub's at all.

Nothing here fetches a URL. Addresses only this site can serve (relative,
``/private/…``, ``/api/method/…``) and ``data:`` images are never copied to
GitHub, and inbound images keep GitHub's address instead of being downloaded.
"""

import hashlib
import re
from collections.abc import Sequence
from html import escape, unescape
from typing import Literal, TypedDict
from urllib.parse import quote, unquote, urlsplit

from bs4 import BeautifulSoup, NavigableString, Tag
from bs4.element import PageElement, PreformattedString
from frappe.utils import sanitize_html
from markdown_it import MarkdownIt
from markdown_it.token import Token
from markdown_it.utils import EnvType, OptionsDict
from markdownify import ASTERISK, ATX, BACKSLASH, MarkdownConverter, abstract_inline_conversion
from mdit_py_plugins.dollarmath import dollarmath_plugin
from mdit_py_plugins.footnote import footnote_plugin

LossCode = Literal[
	# Envision → GitHub: formatting Markdown has no syntax for.
	"text_color",
	"font",
	"alignment",
	"indent",
	"line_height",
	"text_direction",
	"columns",
	"table_header",
	"table_span",
	"table_cell_blocks",
	"table_column_width",
	"image_transform",
	"task_list",
	"mixed_list",
	"alert",
	"unsupported_element",
	"roundtrip_mismatch",
	"body_too_long",
	# Envision → GitHub: addresses GitHub readers cannot open.
	"private_attachment",
	"local_url",
	# Either direction: addresses neither side can show.
	"unsupported_url",
	"inline_data_image",
	# Either direction: text GitHub would show as math.
	"math",
	# GitHub → Envision.
	"raw_html",
	"html_comment",
	"picture",
	"summary_formatting",
	"mixed_task_list",
	"linked_image",
	"sanitizer_removed",
]
ListKind = Literal["bullet", "ordered", "task"]


class MarkdownResult(TypedDict):
	markdown: str
	lossy: bool
	dropped: list[LossCode]


class HtmlResult(TypedDict):
	html: str
	lossy: bool
	dropped: list[LossCode]


class IssueBody(TypedDict):
	# The whole body to send, integration marker included.
	body: str
	# False when GitHub already has this content: send no body at all.
	changed: bool
	lossy: bool
	dropped: list[LossCode]


# GitHub's documented Issue body limit, in characters.
MAX_BODY_LENGTH = 65536
# Dropped but invisible on GitHub, so they never make a result lossy.
HIDDEN_LOSSES: frozenset[LossCode] = frozenset({"html_comment"})

# GitHub shows a newline inside an Issue paragraph as a line break. Raw HTML is
# never rendered as written: _rebuild_html keeps only allowlisted tags.
_markdown = (
	MarkdownIt(
		"commonmark",
		options_update={
			"html": True,
			"breaks": True,
			"alerts": True,
			"strikethrough_single_tilde": True,
		},
	)
	.enable(["table", "strikethrough"])
	.use(footnote_plugin, inline=False)
	# GitHub's dollar math: "$5 and $10" is not math, and no blank lines in $$.
	.use(
		dollarmath_plugin,
		allow_labels=False,
		allow_space=False,
		allow_digits=False,
		allow_blank_lines=False,
	)
)

# The marker's value is a Task name. ERPNext's default, TASK-.YYYY.-.#####, fits.
_MARKER = re.compile(r"[ \t]*<!-- envision:([A-Za-z0-9_-]{8,64}) -->[ \t]*")
_MARKER_VALUE = re.compile(r"[A-Za-z0-9_-]{8,64}")
# One raw HTML tag or comment, as markdown-it hands it over.
_RAW_TAG = re.compile(
	r"<!--[\s\S]*?-->|<(/?)([A-Za-z][A-Za-z0-9-]*)((?:[^<>\"']|\"[^\"]*\"|'[^']*')*)>",
)
_TASK_MARKER = re.compile(r"\[([ xX])\](?:[ \t]+|$)")
_ALERT_TYPES = frozenset({"note", "tip", "important", "warning", "caution"})
# A footnote label GitHub reads as one: no spaces or brackets.
# Text GitHub would read as inline or block math. A lone "$5" or "$5 and $10" is not.
_MATH = re.compile(r"\$\$|(?<![\\$\w])\$(?=[^\s$])[^$\n]+?(?<=[^\s$\\])\$(?![\w$])")
_FOOTNOTE_LABEL = re.compile(r"[^\s\[\]^]{1,64}")
# encodeURIComponent's unescaped characters: the Katex node's attribute format.
_URI_COMPONENT_SAFE = "-_.!~*'()"
_WIDTH = re.compile(r"\d{1,5}%?")
_HEIGHT = re.compile(r"\d{1,5}")
_LANGUAGE = re.compile(r"[\w+#.-]{1,40}")
_WHITESPACE = re.compile(r"\s+")
_EDGES = re.compile(r"(\s*)(.*?)(\s*)", re.DOTALL)
_SPACES = re.compile(r" {2,}")
_BREAK_SPACES = re.compile(r" *\n *")
# Line breaks and atoms (images, math, footnote references) in
# _canonical_inline: never merged or marked.
_BREAK = frozenset({"\x00br"})
_ATOM = frozenset({"\x00atom"})

_HEADINGS = {"h1": 1, "h2": 2, "h3": 3, "h4": 4, "h5": 5, "h6": 6}
_BLOCK_TAGS = frozenset(
	{
		"address",
		"article",
		"aside",
		"blockquote",
		"caption",
		"col",
		"colgroup",
		"dd",
		"details",
		"div",
		"dl",
		"dt",
		"figcaption",
		"figure",
		"footer",
		"header",
		"hr",
		"li",
		"ol",
		"p",
		"pre",
		"section",
		"summary",
		"table",
		"tbody",
		"td",
		"tfoot",
		"th",
		"thead",
		"tr",
		"ul",
		*_HEADINGS,
	}
)
_VOID_TAGS = frozenset({"area", "br", "col", "hr", "img", "input", "wbr"})
_PLAIN_LANGUAGES = frozenset({"plaintext", "plain", "text", "txt"})
_BACKTICK_RUN = re.compile(r"`+")
_DEFAULT_ALIGNMENTS = frozenset({"", "left", "start"})
# What markdownify writes as GitHub Markdown (or GitHub's raw HTML), as the
# editor uses it. Labels and inputs are a task item's checkbox. Desk's <u> is
# written as <ins>, GitHub's underline.
_SUPPORTED_TAGS = frozenset(
	{
		"a",
		"b",
		"blockquote",
		"br",
		"code",
		"col",
		"colgroup",
		"del",
		"div",
		"em",
		"details",
		"hr",
		"i",
		"img",
		"input",
		"ins",
		"kbd",
		"label",
		"li",
		"mark",
		"ol",
		"p",
		"pre",
		"s",
		"section",
		"span",
		"strike",
		"strong",
		"sub",
		"summary",
		"sup",
		"table",
		"tbody",
		"td",
		"tfoot",
		"th",
		"thead",
		"tr",
		"ul",
		*_HEADINGS,
	}
)
_STYLED_BLOCKS = frozenset({"blockquote", "div", "li", "p", "td", "th", *_HEADINGS})
_CLOSED_BY_BREAK = frozenset({"p", "li", "td", "th", *_HEADINGS})


def markdown_to_html(markdown: str | None) -> HtmlResult:
	"""An Issue body as sanitized description HTML, and what it could not carry.

	The HTML is what Frappe's sanitizer keeps. Saving it on a Task sanitizes it
	again (Text Editor fields also link bare addresses), so callers take their
	``html_digest`` baseline from the value the Task holds after saving, not
	from this result.
	"""
	dropped: list[LossCode] = []
	html = _render(markdown or "", dropped)
	if not html:
		return {"html": "", "lossy": _lossy(dropped), "dropped": dropped}
	clean = sanitize_html(html, always_sanitize=True).strip()
	if _canonical_html(clean) != _canonical_html(html):
		_flag(dropped, "sanitizer_removed")
	return {"html": clean, "lossy": _lossy(dropped), "dropped": dropped}


def html_to_markdown(
	html: str | None, *, site_url: str | None = None, check_roundtrip: bool = True
) -> MarkdownResult:
	"""A description's HTML as GitHub Markdown, and what it could not carry.

	``site_url`` limits the private-address check to this site's host; without
	it, any ``/private/…`` or ``/api/method/…`` address counts as private.
	Set ``check_roundtrip=False`` to skip the render and comparison used only
	to report ``roundtrip_mismatch``.
	"""
	source = (html or "").strip()
	if not source:
		return {"markdown": "", "lossy": False, "dropped": []}
	dropped: list[LossCode] = []
	soup = BeautifulSoup(source, "html.parser")
	_prepare(soup, _hostname(site_url) if site_url else None, dropped)
	prepared = str(soup)
	markdown = (
		_Converter(
			autolinks=True,
			bullets="-",
			code_language_callback=_fence_language,
			escape_asterisks=True,
			escape_misc=True,
			escape_underscores=True,
			heading_style=ATX,
			keep_inline_images_in=["div", "p", "span", "td", "th"],
			newline_style=BACKSLASH,
			strong_em_symbol=ASTERISK,
			table_infer_header=False,
		)
		.convert(prepared)
		.strip()
	)
	# Only worth checking when nothing was reported: then any difference is
	# something markdownify escaped or nested in a way that changes the Issue.
	if (
		check_roundtrip
		and not dropped
		and _canonical_html(_render(markdown, [])) != _canonical_html(prepared)
	):
		_flag(dropped, "roundtrip_mismatch")
	return {"markdown": markdown, "lossy": _lossy(dropped), "dropped": dropped}


def issue_body(
	html: str | None,
	*,
	marker: str | None,
	remote_body: str | None = None,
	site_url: str | None = None,
	check_roundtrip: bool = True,
) -> IssueBody:
	"""The Issue body for a description, ready to create or update an Issue.

	- Pass ``marker=None`` for an imported Issue. Otherwise an existing marker
	  on ``remote_body`` takes precedence over the supplied marker.
	- ``remote_body`` is GitHub's current body; leave it out when creating.
	- ``changed`` is False when GitHub already shows this content (markers,
	  line endings and trailing spaces aside): send no ``body`` field then.
	- A ``body_too_long`` result must not be sent; GitHub would refuse it.
	"""
	result = html_to_markdown(html, site_url=site_url, check_roundtrip=check_roundtrip)
	body = result["markdown"]
	if marker is not None:
		body = add_marker(body, find_marker(remote_body) or marker)
	dropped = list(result["dropped"])
	if len(body) > MAX_BODY_LENGTH:
		_flag(dropped, "body_too_long")
	changed = remote_body is None or normalize_markdown(body) != normalize_markdown(remote_body)
	return {"body": body, "changed": changed, "lossy": _lossy(dropped), "dropped": dropped}


# What an inbound copy cannot keep, so editing it in Envision would change it
# on GitHub: edit it there instead.
EDIT_BLOCKING_LOSSES: frozenset[LossCode] = frozenset(
	{
		"raw_html",
		"html_comment",
		"picture",
		"summary_formatting",
		"mixed_task_list",
		"linked_image",
		"unsupported_url",
		"inline_data_image",
		"sanitizer_removed",
	}
)


def blocks_edit(dropped: Sequence[str] | None) -> bool:
	"""Whether a copy converted from GitHub with these ``dropped`` codes must only
	be edited on GitHub."""
	return any(code in EDIT_BLOCKING_LOSSES for code in dropped or ())


def inbound_loss(result: HtmlResult) -> dict[str, int | str | None]:
	"""A sync row's record of GitHub's last copy (``inbound_lossy``,
	``inbound_dropped``): whether Envision may edit it."""
	return {
		"inbound_lossy": int(blocks_edit(result["dropped"])),
		"inbound_dropped": "\n".join(result["dropped"]) or None,
	}


def normalize_markdown(markdown: str | None) -> str:
	"""An Issue body for comparison: no marker, LF endings, no trailing spaces."""
	lines = strip_marker(_unify_newlines(markdown or "")).split("\n")
	return "\n".join(line.rstrip() for line in lines).strip("\n")


def normalize_html(html: str | None) -> str:
	"""Description HTML for comparison.

	Attributes sorted, comments dropped, whitespace collapsed outside ``pre``,
	whitespace between blocks and trailing empty paragraphs removed.
	"""
	markup = _normal_children(BeautifulSoup((html or "").strip(), "html.parser"))
	while markup.endswith("<p></p>"):
		markup = markup.removesuffix("<p></p>")
	return markup


def digest(text: str) -> str:
	return hashlib.sha256(text.encode()).hexdigest()


COMMENT_DISALLOWED_TAGS = ["form", "input", "button"]


def sanitize_comment_html(html: str | None) -> str:
	"""Match Frappe's Comment.validate sanitization."""
	return sanitize_html(html or "", always_sanitize=True, disallowed_tags=COMMENT_DISALLOWED_TAGS)


def html_digest(html: str | None) -> str:
	"""A Task description's value, to compare two of them."""
	return digest(normalize_html(html))


def find_marker(markdown: str | None) -> str | None:
	match = _MARKER.search(markdown or "")
	return match.group(1) if match else None


def strip_marker(markdown: str | None) -> str:
	return _MARKER.sub("", markdown or "").rstrip()


def add_marker(markdown: str | None, marker: str) -> str:
	"""The body with one marker at its end: an HTML comment GitHub hides."""
	if not _MARKER_VALUE.fullmatch(marker):
		raise ValueError("Invalid GitHub integration marker.")
	body = strip_marker(markdown)
	comment = f"<!-- envision:{marker} -->"
	return f"{body}\n\n{comment}" if body else comment


# Inbound: Markdown → editor HTML.


def readable_html(markdown: str | None) -> str:
	"""Markdown as sanitized HTML that is only shown, never saved or sent back, so what it
	could not carry isn't worked out."""
	html = _render(markdown or "", [])
	return sanitize_html(html, always_sanitize=True).strip() if html else ""


def _render(markdown: str, dropped: list[LossCode]) -> str:
	# The unsanitized editor HTML for a body; html_to_markdown's check uses it
	# too, so both directions agree on what Markdown means.
	source = strip_marker(_unify_newlines(markdown))
	if not source.strip():
		return ""
	tokens = _markdown.parse(source)
	_rebuild_raw_html(tokens, dropped)
	_mark_task_items(tokens)
	soup = BeautifulSoup(_markdown.renderer.render(tokens, _markdown.options, {}), "html.parser")
	_to_editor_markup(soup, dropped)
	_drop_layout_whitespace(soup)
	return str(soup).strip()


# The editor's markup for GitHub's extensions, written by markdown-it's render
# rules. Math: the package's Katex node keeps its formula URI-encoded under
# data-rte-text (description-html.ts), and block math is a ```math code block,
# which GitHub draws too. Footnotes: a reference and a section of definitions
# (githubExtensions' FootnoteReference, Footnotes and Footnote).


def _render_math_inline(self, tokens: Sequence[Token], idx: int, options: OptionsDict, env: EnvType) -> str:
	return _katex_tag(str(tokens[idx].content).strip())


def _render_math_block(self, tokens: Sequence[Token], idx: int, options: OptionsDict, env: EnvType) -> str:
	latex = str(tokens[idx].content).strip("\n")
	return f'<pre><code class="language-math">{escape(latex, quote=False)}</code></pre>\n'


def _footnote_label(token: Token) -> str:
	label = str((token.meta or {}).get("label") or "")
	if not _FOOTNOTE_LABEL.fullmatch(label):
		label = str(int((token.meta or {}).get("id", 0)) + 1)
	return label


def _render_footnote_ref(self, tokens: Sequence[Token], idx: int, options: OptionsDict, env: EnvType) -> str:
	label = escape(_footnote_label(tokens[idx]))
	return f'<sup data-footnote-ref="{label}">{label}</sup>'


def _render_footnote_block_open(
	self, tokens: Sequence[Token], idx: int, options: OptionsDict, env: EnvType
) -> str:
	return '<section data-footnotes="">\n'


def _render_footnote_block_close(
	self, tokens: Sequence[Token], idx: int, options: OptionsDict, env: EnvType
) -> str:
	return "</section>\n"


def _render_footnote_open(self, tokens: Sequence[Token], idx: int, options: OptionsDict, env: EnvType) -> str:
	return f'<div data-footnote="{escape(_footnote_label(tokens[idx]))}">'


def _render_footnote_close(
	self, tokens: Sequence[Token], idx: int, options: OptionsDict, env: EnvType
) -> str:
	return "</div>\n"


def _render_nothing(self, tokens: Sequence[Token], idx: int, options: OptionsDict, env: EnvType) -> str:
	return ""


for _rule, _function in (
	("math_inline", _render_math_inline),
	("math_inline_double", _render_math_inline),
	("math_block", _render_math_block),
	("math_block_label", _render_math_block),
	("footnote_ref", _render_footnote_ref),
	("footnote_block_open", _render_footnote_block_open),
	("footnote_block_close", _render_footnote_block_close),
	("footnote_open", _render_footnote_open),
	("footnote_close", _render_footnote_close),
	("footnote_anchor", _render_nothing),
):
	_markdown.add_render_rule(_rule, _function)


def _katex_tag(latex: str) -> str:
	return f'<span class="katex" data-rte-text="{escape(quote(latex, safe=_URI_COMPONENT_SAFE))}"></span>'


# Raw HTML in a body, rebuilt from GitHub's allowlist as the editor holds it.
# Each tag is rebuilt on its own (markdown-it hands over one tag at a time
# inside a paragraph); BeautifulSoup balances them afterwards.

# Tags the Task editor holds, with the attributes kept on each.
_RAW_EDITOR_TAGS: dict[str, frozenset[str]] = {
	**{
		name: frozenset()
		for name in (
			"b",
			"strong",
			"i",
			"em",
			"s",
			"del",
			"strike",
			"code",
			"pre",
			"ul",
			"li",
			"blockquote",
			"hr",
			"br",
			"table",
			"thead",
			"tbody",
			"tr",
			"sub",
			"sup",
			"ins",
			"mark",
			"kbd",
			"summary",
			"p",
			"div",
			*_HEADINGS,
		)
	},
	"a": frozenset({"href", "title"}),
	"ol": frozenset({"start"}),
	"td": frozenset({"align"}),
	"th": frozenset({"align"}),
	"details": frozenset({"open"}),
	"img": frozenset({"src", "alt", "title", "width", "height", "align"}),
}
# Read as another editor tag.
_RAW_RENAMES = {"tt": "code", "samp": "code"}
# GitHub shows these, and the editor has nothing like them: their text stays,
# but the copy is lossy.
_RAW_LOST_TAGS = frozenset({"caption", "dd", "dl", "dt", "q", "rp", "rt", "ruby", "var"})
# GFM's tagfilter: shown as the text it is.
_RAW_FILTERED_TAGS = frozenset(
	{"title", "textarea", "style", "xmp", "iframe", "noembed", "noframes", "script", "plaintext"}
)
# Paragraph and image alignment (``<p align="center">``) is lost on blocks.
_RAW_ALIGNED_BLOCKS = frozenset({"p", "div", *_HEADINGS})


def _rebuild_raw_html(tokens: list[Token], dropped: list[LossCode]) -> None:
	for token in tokens:
		if token.type == "html_block":
			token.content = _raw_html(token.content, dropped)
		elif token.type == "inline" and token.children:
			for child in token.children:
				if child.type == "html_inline":
					child.content = _raw_html(child.content, dropped)


def _raw_html(raw: str, dropped: list[LossCode]) -> str:
	parts: list[str] = []
	position = 0
	for match in _RAW_TAG.finditer(raw):
		parts.append(_raw_text(raw[position : match.start()]))
		parts.append(_raw_tag(match, dropped))
		position = match.end()
	parts.append(_raw_text(raw[position:]))
	return "".join(parts)


def _raw_text(text: str) -> str:
	# Text inside raw HTML is HTML source: its entities mean what they say.
	return escape(unescape(text), quote=False)


def _raw_tag(match: re.Match[str], dropped: list[LossCode]) -> str:
	raw = match.group(0)
	if raw.startswith("<!--"):
		# Hidden on GitHub; the editor has nowhere to keep one, so an edit here
		# would delete it there (blocks_edit).
		_flag(dropped, "html_comment")
		return ""
	closing, name = bool(match.group(1)), match.group(2).lower()
	name = _RAW_RENAMES.get(name, name)
	if name in _RAW_FILTERED_TAGS:
		return escape(raw, quote=False)
	if name in ("picture",):
		_flag(dropped, "picture")
		return ""
	if name in _RAW_LOST_TAGS:
		_flag(dropped, "raw_html")
		return ""
	allowed = _RAW_EDITOR_TAGS.get(name)
	if allowed is None:
		# GitHub strips tags outside its allowlist (<u>, <font>) and shows
		# others as their text (<span>, <small>, <abbr>), as this does.
		return ""
	if closing:
		return "" if name in _VOID_TAGS else f"</{name}>"
	parsed = BeautifulSoup(f"<{name}{match.group(3)}>", "html.parser").find(name)
	attributes: dict[str, str] = {}
	if isinstance(parsed, Tag):
		if name in _RAW_ALIGNED_BLOCKS and _attr(parsed, "align").strip().lower() not in _DEFAULT_ALIGNMENTS:
			_flag(dropped, "raw_html")
		if name in ("td", "th") and (
			_attr(parsed, "colspan").strip() not in ("", "1")
			or _attr(parsed, "rowspan").strip() not in ("", "1")
		):
			_flag(dropped, "raw_html")
		if name == "img":
			return _raw_image(parsed, dropped)
		for attribute in sorted(allowed):
			if not parsed.has_attr(attribute):
				continue
			value = _attr(parsed, attribute).strip()
			if attribute in ("align",):
				value = value.lower()
				if value not in ("left", "center", "right"):
					continue
			elif attribute == "start" and not value.isdigit():
				continue
			attributes[attribute] = value
	values = "".join(
		f' {attribute}="{escape(value)}"' if value or attribute != "open" else " open"
		for attribute, value in attributes.items()
	)
	return f"<{name}{values}>"


def _raw_image(image: Tag, dropped: list[LossCode]) -> str:
	source = _attr(image, "src").strip()
	scheme = _scheme(source)
	if scheme not in ("http", "https"):
		_flag(dropped, "inline_data_image" if scheme == "data" else "unsupported_url")
		return escape(_attr(image, "alt"), quote=False)
	attributes = {"src": source, "alt": _attr(image, "alt")}
	width = _attr(image, "width").strip()
	if _WIDTH.fullmatch(width):
		attributes["width"] = width
	height = _attr(image, "height").strip()
	if _HEIGHT.fullmatch(height):
		attributes["height"] = height
	align = _attr(image, "align").strip().lower()
	if align in ("left", "right"):
		attributes["align"] = align
	title = _attr(image, "title")
	if title:
		attributes["title"] = title
	return _image_tag(attributes)


def _mark_task_items(tokens: list[Token]) -> None:
	# GitHub task list items: "[ ] " or "[x] " opening a list item's first
	# paragraph, in any list. The marker leaves the text; _to_editor_list reads
	# the mark.
	for index in range(2, len(tokens)):
		token = tokens[index]
		if (
			token.type != "inline"
			or tokens[index - 1].type != "paragraph_open"
			or tokens[index - 2].type != "list_item_open"
		):
			continue
		first = token.children[0] if token.children else None
		if first is None or first.type != "text":
			continue
		match = _TASK_MARKER.match(first.content)
		if match is None:
			continue
		first.content = first.content[match.end() :]
		tokens[index - 2].attrSet("data-task", "false" if match.group(1) == " " else "true")


def _to_editor_markup(soup: BeautifulSoup, dropped: list[LossCode]) -> None:
	# Column alignment is the cell's align attribute, as GitHub writes it.
	for cell in soup.find_all(["th", "td"]):
		if isinstance(cell, Tag) and cell.has_attr("style"):
			align = _style(cell).get("text-align", "")
			del cell["style"]
			if align in ("left", "center", "right"):
				cell["align"] = align
	for alert in soup.select("div.markdown-alert"):
		if isinstance(alert, Tag):
			_to_editor_alert(soup, alert)
	for details in soup.find_all("details"):
		if isinstance(details, Tag):
			_to_editor_details(soup, details, dropped)
	for link in soup.find_all("a"):
		if isinstance(link, Tag):
			_to_editor_link(link, dropped)
	for code in soup.find_all("code"):
		if isinstance(code, Tag) and isinstance(code.parent, Tag) and code.parent.name == "pre":
			_strip_final_newline(code)
	for image in soup.find_all("img"):
		if isinstance(image, Tag):
			_to_editor_image(soup, image, dropped)
	for listing in soup.find_all(["ul", "ol"]):
		if isinstance(listing, Tag):
			_to_editor_list(soup, listing, dropped)


def _to_editor_alert(soup: BeautifulSoup, alert: Tag) -> None:
	# markdown-it's alert (<div class="markdown-alert markdown-alert-note">
	# with a title paragraph) as the editor's blockquote with data-alert.
	kind = next(
		(
			name.removeprefix("markdown-alert-")
			for name in _classes(alert)
			if name.removeprefix("markdown-alert-") in _ALERT_TYPES
		),
		"note",
	)
	title = alert.find("p", class_="markdown-alert-title", recursive=False)
	if isinstance(title, Tag):
		title.decompose()
	alert.name = "blockquote"
	if isinstance(alert.parent, BeautifulSoup):
		alert.attrs = {"data-alert": kind}
	else:
		# GitHub draws an alert only at the top level; a nested one is a quote
		# showing its marker as text.
		alert.attrs = {}
		first = next((child for child in alert.children if isinstance(child, Tag)), None)
		if isinstance(first, Tag) and first.name == "p":
			first.insert(0, NavigableString("\n"))
			first.insert(0, soup.new_tag("br"))
			first.insert(0, NavigableString(f"[!{kind.upper()}]"))
		else:
			marker = soup.new_tag("p")
			marker.string = f"[!{kind.upper()}]"
			alert.insert(0, marker)
	# The editor's blockquote holds at least one block.
	if not any(isinstance(child, Tag) or not _blank(child) for child in alert.children):
		alert.append(soup.new_tag("p"))


def _to_editor_details(soup: BeautifulSoup, details: Tag, dropped: list[LossCode]) -> None:
	# The editor's Details node: a <summary> of plain text, then a
	# <div data-type="detailsContent"> of blocks.
	summary = details.find("summary", recursive=False)
	content = soup.new_tag("div", attrs={"data-type": "detailsContent"})
	for child in list(details.children):
		if child is summary:
			continue
		content.append(child.extract())
	if not isinstance(summary, Tag):
		summary = soup.new_tag("summary")
		summary.string = "Details"
	elif summary.find(True) is not None:
		_flag(dropped, "summary_formatting")
		text = _WHITESPACE.sub(" ", summary.get_text()).strip()
		summary.clear()
		summary.string = text
	if not any(isinstance(child, Tag) or not _blank(child) for child in content.children):
		content.append(soup.new_tag("p"))
	open_ = details.has_attr("open")
	details.clear()
	details.attrs = {"open": ""} if open_ else {}
	details.append(summary)
	details.append(content)


def _to_editor_link(link: Tag, dropped: list[LossCode]) -> None:
	# Addresses relative to the repository mean nothing on this site. A
	# footnote's own anchors are not links here.
	address = _attr(link, "href").strip()
	if _scheme(address) not in ("http", "https", "mailto"):
		_flag(dropped, "unsupported_url")
		link.unwrap()
		return
	attributes = {"href": address, "rel": "noopener noreferrer"}
	title = _attr(link, "title")
	if title:
		attributes["title"] = title
	link.attrs = attributes


def _strip_final_newline(code: Tag) -> None:
	# Markdown ends every code block with a newline the editor would keep as
	# an empty last line.
	strings = [text for text in code.find_all(string=True) if isinstance(text, NavigableString)]
	if strings and str(strings[-1]).endswith("\n"):
		strings[-1].replace_with(NavigableString(str(strings[-1])[:-1]))


# Where an image on its own is a block image rather than one in a line of text.
_IMAGE_BLOCK_PARENTS = frozenset({"[document]", "blockquote", "details", "section"})


def _block_div(tag: Tag) -> bool:
	# A collapsed section's body and a footnote hold blocks, as the document does.
	return tag.name == "div" and (tag.get("data-type") == "detailsContent" or tag.has_attr("data-footnote"))


def _to_editor_image(soup: BeautifulSoup, image: Tag, dropped: list[LossCode]) -> None:
	# The editor's two image nodes (Image-DK6hTABa.js in reactjs-tiptap-editor):
	# a block image is <div class="image"><img></div>, an inline one
	# <span class="image"><img inline="true"></span>. Its own attributes are
	# stored under data-rte- names (description-html.ts).
	source = _attr(image, "src").strip()
	scheme = _scheme(source)
	if scheme not in ("http", "https"):
		_flag(dropped, "inline_data_image" if scheme == "data" else "unsupported_url")
		image.replace_with(NavigableString(_attr(image, "alt")))
		return
	attributes = {"src": source, "alt": _attr(image, "alt")}
	width = _attr(image, "width")
	if _WIDTH.fullmatch(width):
		attributes["width"] = width
	height = _attr(image, "height")
	if _HEIGHT.fullmatch(height):
		attributes["height"] = height
	align = _attr(image, "align").lower()
	if align in ("left", "right"):
		attributes["align"] = align
	caption = _attr(image, "title")
	if caption:
		attributes["data-rte-caption"] = caption
	image.attrs = attributes
	if image.find_parent("a") is not None:
		_flag(dropped, "linked_image")
	parent = image.parent
	if isinstance(parent, Tag) and parent.name == "p" and _sole_child(parent, image):
		wrapper = soup.new_tag("div", attrs={"class": "image"})
		parent.replace_with(wrapper)
		wrapper.append(image)
		return
	if isinstance(parent, Tag) and (parent.name in _IMAGE_BLOCK_PARENTS or _block_div(parent)):
		image.wrap(soup.new_tag("div", attrs={"class": "image"}))
		return
	image["data-rte-inline"] = "true"
	image.wrap(soup.new_tag("span", attrs={"class": "image"}))


def _to_editor_list(soup: BeautifulSoup, listing: Tag, dropped: list[LossCode]) -> None:
	# The editor's task lists hold only task items, bulleted or numbered
	# (githubExtensions' TaskList ``ordered``); a task item may hold any blocks.
	items = [child for child in listing.children if isinstance(child, Tag) and child.name == "li"]
	tasks = [item for item in items if item.has_attr("data-task")]
	if not tasks:
		return
	if len(tasks) < len(items):
		_flag(dropped, "mixed_task_list")
		for item in tasks:
			_restore_task_text(item)
		return
	attributes = {"class": "task-list", "data-type": "taskList"}
	if listing.name == "ol" and _attr(listing, "start") not in ("", "1"):
		attributes["start"] = _attr(listing, "start")
	listing.attrs = attributes
	for item in items:
		_to_editor_task_item(soup, item)


def _restore_task_text(item: Tag) -> None:
	prefix = "[ ] " if _attr(item, "data-task") == "false" else "[x] "
	del item["data-task"]
	first = next((child for child in item.children if not _blank(child)), None)
	target = first if isinstance(first, Tag) and first.name == "p" else item
	target.insert(0, NavigableString(prefix))


def _to_editor_task_item(soup: BeautifulSoup, item: Tag) -> None:
	# TipTap's TaskItem (nested): <li data-type="taskItem" data-checked>
	# holding a checkbox label and a <div> of a paragraph then any blocks. The
	# state lives on data-checked: Frappe strips a comment's <input>.
	checked = _attr(item, "data-task") == "true"
	content = soup.new_tag("div")
	paragraph: Tag | None = None
	for child in list(item.children):
		child.extract()
		if isinstance(child, Tag) and child.name in _BLOCK_TAGS:
			paragraph = None
			content.append(child)
		elif paragraph is not None:
			paragraph.append(child)
		elif not _blank(child):
			paragraph = soup.new_tag("p")
			paragraph.append(child)
			content.append(paragraph)
	first = next((child for child in content.children if isinstance(child, Tag)), None)
	if first is None or first.name != "p":
		content.insert(0, soup.new_tag("p"))
	else:
		# A tight item's text ends with the newline before its nested list.
		_strip_trailing_whitespace(first)
	item.attrs = {
		"class": "task-list-item",
		"data-checked": "true" if checked else "false",
		"data-type": "taskItem",
	}
	label = soup.new_tag("label")
	checkbox = soup.new_tag("input", attrs={"type": "checkbox"})
	if checked:
		checkbox["checked"] = "checked"
	label.append(checkbox)
	label.append(soup.new_tag("span"))
	item.append(label)
	item.append(content)


def _strip_trailing_whitespace(paragraph: Tag) -> None:
	last = paragraph.contents[-1] if paragraph.contents else None
	if isinstance(last, NavigableString) and not isinstance(last, PreformattedString):
		stripped = str(last).rstrip()
		if stripped:
			last.replace_with(NavigableString(stripped))
		else:
			last.extract()


def _drop_layout_whitespace(soup: BeautifulSoup) -> None:
	# The renderer's newlines between blocks; the editor ignores them. Merge
	# adjacent strings first (a removed alert title leaves two).
	soup.smooth()
	for text in list(soup.find_all(string=True)):
		if (
			not isinstance(text, NavigableString)
			or isinstance(text, PreformattedString)
			or str(text).strip()
			or "\n" not in str(text)
			or text.find_parent("pre") is not None
		):
			continue
		if _block_or_none(text.previous_sibling) and _block_or_none(text.next_sibling):
			text.extract()


# Outbound: editor HTML → Markdown, written by markdownify.
#
# _prepare only reads the editor's markup, except for four changes
# markdownify needs: addresses GitHub readers cannot open are taken out (their
# text stays), Desk's Quill bullet lists become <ul>, an image caption becomes
# its title, and a line break that ends a block (which Markdown cannot write)
# goes.


def _prepare(soup: BeautifulSoup, site_host: str | None, dropped: list[LossCode]) -> None:
	_drop_closing_breaks(soup)
	for tag in list(soup.find_all(True)):
		if not isinstance(tag, Tag):
			continue
		name = tag.name
		if name == "u":
			# Desk's underline: GitHub's is <ins>.
			tag.name = name = "ins"
		if name not in _SUPPORTED_TAGS:
			_flag(dropped, "unsupported_element")
		# An image's wrapper is centred by default; its size and float are
		# checked on the image.
		if name in _STYLED_BLOCKS and "image" not in _classes(tag):
			_check_block_style(tag, dropped)
		if name in ("span", "mark"):
			_check_inline_style(tag, dropped)
		elif name == "div":
			_check_div(tag, dropped)
		elif name in ("ul", "ol"):
			_prepare_list(tag, dropped)
		elif name == "table":
			_check_table(tag, dropped)
		elif name == "blockquote" and _alert_kind(tag):
			# GitHub draws an alert only at the top level.
			if any(isinstance(parent, Tag) and parent.name != "[document]" for parent in tag.parents):
				_flag(dropped, "alert")
		elif name == "a":
			_prepare_link(tag, site_host, dropped)
		elif name == "img":
			_prepare_image(tag, site_host, dropped)
	# markdownify writes <kbd> as code; GitHub's <kbd> holds Markdown.
	for key in soup.find_all("kbd"):
		if isinstance(key, Tag):
			key.name = "x-kbd"


def _check_block_style(tag: Tag, dropped: list[LossCode]) -> None:
	style = _style(tag)
	classes = _classes(tag)
	if style.get("text-align", "") not in _DEFAULT_ALIGNMENTS or any(
		name.startswith("ql-align-") for name in classes
	):
		_flag(dropped, "alignment")
	if "line-height" in style:
		_flag(dropped, "line_height")
	if (
		_attr(tag, "data-indent") not in ("", "0")
		or any(name in style for name in ("margin-left", "padding-left", "text-indent"))
		or any(name.startswith("ql-indent-") for name in classes)
	):
		_flag(dropped, "indent")
	if _attr(tag, "dir").lower() in ("rtl", "ltr"):
		_flag(dropped, "text_direction")


def _check_inline_style(span: Tag, dropped: list[LossCode]) -> None:
	style = _style(span)
	if any(name in style for name in ("color", "background-color", "background")) or (
		span.name == "mark" and _attr(span, "data-color")
	):
		_flag(dropped, "text_color")
	if any(name in style for name in ("font-family", "font-size")):
		_flag(dropped, "font")
	if "line-height" in style:
		_flag(dropped, "line_height")


def _check_div(div: Tag, dropped: list[LossCode]) -> None:
	classes = _classes(div)
	if "columns" in classes or "column" in classes:
		_flag(dropped, "columns")
	elif any(name.startswith("ql-code-block") for name in classes):
		# Desk's Quill code blocks are lines of <div>, not <pre>.
		_flag(dropped, "unsupported_element")


def _prepare_list(listing: Tag, dropped: list[LossCode]) -> None:
	# The editor's task lists are written as GitHub's ([ ] / [x]). Desk's
	# Quill writes every list as <ol>, marking each item; one holding only
	# bullets becomes <ul>, and its checklists are not carried.
	if _attr(listing, "data-type") == "taskList":
		return
	kind = _list_kind(listing)
	items = [child for child in listing.children if isinstance(child, Tag) and child.name == "li"]
	marks = {_attr(item, "data-list") for item in items} - {""}
	if {"checked", "unchecked"} & marks:
		_flag(dropped, "task_list")
	if len(marks) > 1:
		_flag(dropped, "mixed_list")
	elif kind == "bullet" and listing.name == "ol":
		listing.name = "ul"


def _check_table(table: Tag, dropped: list[LossCode]) -> None:
	# GitHub tables: one header row first, no spans, one line per cell.
	found = [row for row in table.find_all("tr") if isinstance(row, Tag)]
	# Rows of a nested table are that table's.
	rows = [row for row in found if row.find_parent("table") is table]
	for index, row in enumerate(rows):
		cells = [cell for cell in row.children if isinstance(cell, Tag) and cell.name in ("th", "td")]
		if any((cell.name == "th") != (index == 0) for cell in cells):
			_flag(dropped, "table_header")
		for cell in cells:
			_check_cell(cell, dropped)


def _check_cell(cell: Tag, dropped: list[LossCode]) -> None:
	if _attr(cell, "colspan") not in ("", "1") or _attr(cell, "rowspan") not in ("", "1"):
		_flag(dropped, "table_span")
	if _attr(cell, "data-rte-colwidth") or _attr(cell, "colwidth"):
		_flag(dropped, "table_column_width")
	# markdownify writes a cell on one line, line breaks as spaces.
	blocks = [child for child in cell.children if isinstance(child, Tag) and child.name in _BLOCK_TAGS]
	paragraph = len(blocks) <= 1 and all(block.name in ("p", "div") for block in blocks)
	if not paragraph or cell.find("br") is not None:
		_flag(dropped, "table_cell_blocks")


def _prepare_link(link: Tag, site_host: str | None, dropped: list[LossCode]) -> None:
	address = _attr(link, "href").strip()
	if address and not _publishable(address, site_host, dropped, image=False):
		link.unwrap()


def _prepare_image(image: Tag, site_host: str | None, dropped: list[LossCode]) -> None:
	if "true" in (_attr(image, "data-rte-flipx"), _attr(image, "data-rte-flipy")):
		_flag(dropped, "image_transform")
	address = _attr(image, "src").strip()
	if not address or not _publishable(address, site_host, dropped, image=True):
		image.replace_with(NavigableString(_attr(image, "alt")))
		return
	# The editor stores its caption apart; markdownify writes the title.
	caption = _attr(image, "data-rte-caption")
	if caption and not _attr(image, "title"):
		image["title"] = caption


def _publishable(address: str, site_host: str | None, dropped: list[LossCode], *, image: bool) -> bool:
	# Only addresses a GitHub reader can open. Nothing is fetched.
	try:
		parts = urlsplit(address)
	except ValueError:
		_flag(dropped, "unsupported_url")
		return False
	scheme = parts.scheme.lower()
	if scheme == "mailto" and not image:
		return True
	if scheme == "data":
		_flag(dropped, "inline_data_image" if image else "unsupported_url")
		return False
	if not scheme:
		_flag(dropped, "private_attachment" if _private_path(parts.path) else "local_url")
		return False
	if scheme not in ("http", "https") or not parts.netloc:
		_flag(dropped, "unsupported_url")
		return False
	if _private_path(parts.path) and (site_host is None or parts.hostname == site_host):
		_flag(dropped, "private_attachment")
		return False
	return True


def _drop_closing_breaks(soup: BeautifulSoup) -> None:
	# Markdown cannot end a paragraph with a line break; a reader sees none.
	for line_break in reversed(soup.find_all("br")):
		if not isinstance(line_break, Tag):
			continue
		parent = line_break.parent
		if (
			isinstance(parent, Tag)
			and parent.name in _CLOSED_BY_BREAK
			and all(_blank(sibling) for sibling in line_break.next_siblings)
		):
			line_break.decompose()


class _Converter(MarkdownConverter):
	"""markdownify, writing the Task editor's GitHub nodes as GitHub writes them.

	- A code fence is longer than any backtick run in its code: markdownify
	  always fences with three backticks, so a line of ``` inside the code
	  would end the block early on GitHub.
	- Task items are ``[ ]``/``[x]`` items, alerts ``> [!NOTE]``, math
	  ``$…$``, footnotes ``[^label]`` and their definitions.
	- What Markdown has no syntax for is GitHub's raw HTML: ``<ins>``,
	  ``<mark>``, ``<sub>``, ``<sup>``, ``<kbd>``, ``<details>`` and a sized or
	  floated ``<img>``.
	- Table columns keep their alignment (``:---:``).
	"""

	def convert_pre(self, el, text, parent_tags):
		markdown = super().convert_pre(el, text, parent_tags)
		longest = max((len(run) for run in _BACKTICK_RUN.findall(text)), default=0)
		if longest < 3:
			return markdown
		# markdownify writes "\n\n```lang\n<code>\n```\n\n": widen both fences.
		fence = "`" * (longest + 1)
		opening, _, rest = markdown.partition("```")
		body, _, closing = rest.rpartition("```")
		return f"{opening}{fence}{body}{fence}{closing}"

	def escape(self, text, parent_tags):
		# markdownify does not escape "$"; GitHub would show $…$ as math.
		text = super().escape(text, parent_tags)
		if text and _MATH.search(text):
			text = text.replace("$", "\\$")
		return text

	convert_ins = abstract_inline_conversion(lambda self: "<ins>")
	convert_mark = abstract_inline_conversion(lambda self: "<mark>")
	convert_sub = abstract_inline_conversion(lambda self: "<sub>")
	convert_x_kbd = abstract_inline_conversion(lambda self: "<kbd>")
	_convert_sup = abstract_inline_conversion(lambda self: "<sup>")

	def convert_sup(self, el, text, parent_tags):
		label = _attr(el, "data-footnote-ref")
		if label:
			return f"[^{label}]"
		return self._convert_sup(el, text, parent_tags)

	def convert_span(self, el, text, parent_tags):
		if "katex" in _classes(el):
			latex = _katex_latex(el).strip()
			return f"${latex}$" if latex else ""
		return text

	def convert_li(self, el, text, parent_tags):
		if _attr(el, "data-type") == "taskItem":
			check = "[x]" if _attr(el, "data-checked") == "true" else "[ ]"
			text = f"{check} {(text or '').strip()}"
		return super().convert_li(el, text, parent_tags)

	def convert_blockquote(self, el, text, parent_tags):
		kind = _alert_kind(el)
		# Only a top-level alert is one on GitHub (_prepare reports the rest).
		if kind and not set(parent_tags) - {"[document]"}:
			text = f"[!{kind.upper()}]\n\n{(text or '').strip()}"
		return super().convert_blockquote(el, text, parent_tags)

	def convert_summary(self, el, text, parent_tags):
		# Written by convert_details, as plain text.
		return ""

	def convert_details(self, el, text, parent_tags):
		summary = el.find("summary", recursive=False)
		title = _WHITESPACE.sub(" ", summary.get_text()).strip() if isinstance(summary, Tag) else ""
		opening = "<details open>" if el.has_attr("open") else "<details>"
		body = (text or "").strip()
		parts = [opening, f"<summary>{escape(title, quote=False)}</summary>"]
		return "\n\n" + "\n".join(parts) + "\n\n" + (body + "\n\n" if body else "") + "</details>\n\n"

	def convert_div(self, el, text, parent_tags):
		label = _attr(el, "data-footnote")
		if label and "_inline" not in parent_tags:
			lines = (text or "").strip().split("\n")
			rest = "\n".join(f"    {line}" if line else "" for line in lines[1:])
			return f"\n\n[^{label}]: {lines[0]}" + (f"\n{rest}" if rest else "") + "\n\n"
		return super().convert_div(el, text, parent_tags)

	def convert_img(self, el, text, parent_tags):
		sized = {
			name: value
			for name, value in (
				("width", _attr(el, "width").strip()),
				("height", _attr(el, "height").strip()),
				("align", _attr(el, "align").strip().lower()),
			)
			if (name == "width" and _WIDTH.fullmatch(value))
			or (name == "height" and _HEIGHT.fullmatch(value))
			or (name == "align" and value in ("left", "right"))
		}
		if not sized:
			return super().convert_img(el, text, parent_tags)
		attributes = {"src": _attr(el, "src"), "alt": _attr(el, "alt")}
		title = _attr(el, "title")
		if title:
			attributes["title"] = title
		return _image_tag({**attributes, **sized})

	def convert_tr(self, el, text, parent_tags):
		markdown = super().convert_tr(el, text, parent_tags)
		cells = [cell for cell in el.children if isinstance(cell, Tag) and cell.name in ("th", "td")]
		aligns = [_cell_align(cell) for cell in cells]
		# markdownify writes the delimiter row under the header row.
		plain = "| " + " | ".join(["---"] * len(cells)) + " |"
		if not any(aligns) or plain not in markdown:
			return markdown
		delimiter = "| " + " | ".join(_ALIGN_DELIMITERS[align] for align in aligns) + " |"
		return markdown.replace(plain, delimiter, 1)


_ALIGN_DELIMITERS = {"": "---", "left": ":---", "center": ":---:", "right": "---:"}


def _cell_align(cell: Tag) -> str:
	align = _attr(cell, "align").strip().lower()
	return align if align in ("left", "center", "right") else ""


def _alert_kind(tag: Tag) -> str:
	kind = _attr(tag, "data-alert").strip().lower()
	return kind if kind in _ALERT_TYPES else ""


def _katex_latex(span: Tag) -> str:
	# The package's Katex node keeps its formula URI-encoded.
	return unquote(_attr(span, "data-rte-text") or _attr(span, "text"))


def _fence_language(pre: Tag) -> str:
	# markdownify's code_language_callback: the fence's info string.
	code = pre.find("code")
	return _code_language(code if isinstance(code, Tag) else pre)


def _private_path(path: str) -> bool:
	# Frappe's private files and method calls need this site's session.
	path = unquote(path).lower()
	return path.startswith(("/private/", "/api/method/")) or "/private/files/" in path


def _list_kind(listing: Tag) -> ListKind:
	# The editor marks task lists; Desk's Quill editor marks list items.
	if _attr(listing, "data-type") == "taskList":
		return "task"
	marks = {
		_attr(item, "data-list") for item in listing.children if isinstance(item, Tag) and item.name == "li"
	}
	if marks and marks <= {"checked", "unchecked"}:
		return "task"
	if listing.name == "ul" or marks == {"bullet"}:
		return "bullet"
	return "ordered"


def _task_checked(item: Tag) -> bool:
	return _attr(item, "data-checked") == "true" or _attr(item, "data-list") == "checked"


def _list_start(listing: Tag) -> int:
	try:
		return min(max(int(_attr(listing, "start") or 1), 0), 999999999)
	except ValueError:
		return 1


def _code_language(code: Tag) -> str:
	for name in _classes(code):
		language = name.removeprefix("language-")
		if language != name:
			if language.lower() in _PLAIN_LANGUAGES or not _LANGUAGE.fullmatch(language):
				return ""
			return language
	return ""


def _image_tag(attributes: dict[str, str]) -> str:
	values = "".join(f' {name}="{escape(value)}"' for name, value in attributes.items())
	return f"<img{values}>"


# Comparison: one form for both sides, so a round trip can be checked.


def _canonical_html(html: str) -> list[str]:
	# What a reader sees, in supported structure: the editor's wrappers
	# (task item labels, list item paragraphs, image wrappers) and
	# whitespace are not part of it.
	# GitHub lists footnote definitions at the end, wherever they were written.
	blocks = _canonical_blocks(BeautifulSoup(html, "html.parser"))
	return [block for block in blocks if not block.startswith("footnote[")] + [
		block for block in blocks if block.startswith("footnote[")
	]


def _canonical_blocks(parent: Tag) -> list[str]:
	blocks: list[str] = []
	run: list[PageElement] = []
	for child in list(parent.children):
		if isinstance(child, Tag) and child.name in _BLOCK_TAGS:
			_canonical_paragraph(run, blocks)
			run = []
			blocks.extend(_canonical_block(child))
		else:
			run.append(child)
	_canonical_paragraph(run, blocks)
	return blocks


def _canonical_paragraph(nodes: list[PageElement], blocks: list[str]) -> None:
	text = _canonical_inline(nodes)
	if text:
		blocks.append("p:" + text)


def _canonical_block(tag: Tag) -> list[str]:
	name = tag.name
	if name == "p" or (name == "div" and "image" in _classes(tag)):
		text = _canonical_inline(list(tag.children))
		return ["p:" + text] if text else []
	if name in _HEADINGS:
		text = _canonical_inline(list(tag.children))
		return [f"h{_HEADINGS[name]}:{text}"] if text else []
	if name in ("ul", "ol"):
		kind = _list_kind(tag)
		items: list[str] = []
		for item in tag.children:
			if not (isinstance(item, Tag) and item.name == "li"):
				continue
			container = item.find("div", recursive=False) if kind == "task" else None
			check = ("[x]" if _task_checked(item) else "[ ]") if kind == "task" else ""
			inner = _canonical_blocks(container if isinstance(container, Tag) else item)
			items.append(f"{check}({';'.join(inner)})")
		label = f"ordered{_list_start(tag)}" if tag.name == "ol" else "bullet"
		return [f"{label}{kind if kind == 'task' else ''}({','.join(items)})"]
	if name == "blockquote":
		return [f"quote{_alert_kind(tag)}({';'.join(_canonical_blocks(tag))})"]
	if name == "details":
		return [f"details{'+' if tag.has_attr('open') else ''}({';'.join(_canonical_blocks(tag))})"]
	if name == "summary":
		return ["summary:" + _WHITESPACE.sub(" ", tag.get_text()).strip()]
	if name == "div" and _attr(tag, "data-footnote"):
		return [f"footnote[{_attr(tag, 'data-footnote')}]({';'.join(_canonical_blocks(tag))})"]
	if name == "pre":
		code = tag.find("code")
		source = code if isinstance(code, Tag) else tag
		text = source.get_text().removesuffix("\n")
		return [f"code:{_code_language(source)}:{text}"]
	if name == "hr":
		return ["hr"]
	if name == "table":
		rows: list[str] = []
		for row in tag.find_all("tr"):
			if not (isinstance(row, Tag) and row.find_parent("table") is tag):
				continue
			cells = [
				f"{cell.name}{_cell_align(cell)}:"
				+ "\n".join(block.removeprefix("p:") for block in _canonical_blocks(cell))
				for cell in row.children
				if isinstance(cell, Tag) and cell.name in ("th", "td")
			]
			rows.append(f"row({','.join(cells)})")
		return [f"table({';'.join(rows)})"]
	if name in ("colgroup", "col"):
		return []
	return _canonical_blocks(tag)


def _canonical_inline(nodes: list[PageElement]) -> str:
	runs: list[tuple[frozenset[str], str]] = []
	for node in nodes:
		_canonical_runs(node, frozenset(), runs)
	merged: list[tuple[frozenset[str], str]] = []
	for marks, text in runs:
		if marks in (_BREAK, _ATOM):
			merged.append((marks, text))
			continue
		text = _WHITESPACE.sub(" ", text)
		if merged and merged[-1][0] == marks:
			merged[-1] = (marks, merged[-1][1] + text)
		else:
			merged.append((marks, text))
	parts: list[str] = []
	for marks, text in merged:
		if marks == _BREAK:
			parts.append("\n")
		elif marks == _ATOM:
			parts.append(f"\x00{text}\x00")
		elif not marks:
			parts.append(text)
		else:
			# Spaces at a mark's edge read the same outside it.
			match = _EDGES.fullmatch(text)
			lead, core, trail = match.groups() if match else ("", text, "")
			parts.append(" " if lead else "")
			if core:
				parts.append(f"\x01{','.join(sorted(marks))}\x02{core}\x03")
			parts.append(" " if trail else "")
	text = _BREAK_SPACES.sub("\n", _SPACES.sub(" ", "".join(parts)))
	return text.strip(" \n")


def _canonical_runs(node: PageElement, marks: frozenset[str], runs: list[tuple[frozenset[str], str]]) -> None:
	if isinstance(node, PreformattedString):
		return
	if isinstance(node, NavigableString):
		runs.append((marks, str(node)))
		return
	if not isinstance(node, Tag):
		return
	name = node.name
	if name == "br":
		runs.append((_BREAK, "\n"))
		return
	if name == "img":
		align = _attr(node, "align").lower()
		runs.append(
			(
				_ATOM,
				"|".join(
					(
						unquote(_attr(node, "src").strip()),
						_WHITESPACE.sub(" ", _attr(node, "alt")).strip(),
						_attr(node, "width") if _WIDTH.fullmatch(_attr(node, "width")) else "",
						_attr(node, "height") if _HEIGHT.fullmatch(_attr(node, "height")) else "",
						align if align in ("left", "right") else "",
					)
				),
			)
		)
		return
	if name == "span" and "katex" in _classes(node):
		runs.append((_ATOM, "math|" + _katex_latex(node).strip()))
		return
	if name == "sup" and _attr(node, "data-footnote-ref"):
		runs.append((_ATOM, "footnote|" + _attr(node, "data-footnote-ref")))
		return
	if name == "input":
		return
	if name == "code":
		runs.append((marks | {"code"}, node.get_text()))
		return
	if name in ("strong", "b"):
		marks = marks | {"b"}
	elif name in ("em", "i"):
		marks = marks | {"i"}
	elif name in ("s", "del", "strike"):
		marks = marks | {"s"}
	elif name in ("ins", "u"):
		marks = marks | {"ins"}
	elif name in ("mark", "sub", "sup", "kbd"):
		marks = marks | {name}
	elif name == "x-kbd":
		marks = marks | {"kbd"}
	elif name == "a":
		address = _attr(node, "href").strip()
		# A link showing its own address reads as that address, which
		# GitHub and Frappe both link anyway.
		if address and node.get_text().strip() != address:
			marks = marks | {"a=" + unquote(address)}
	for child in node.children:
		_canonical_runs(child, marks, runs)


def _normal_children(parent: Tag) -> str:
	children = list(parent.children)
	layout = any(isinstance(child, Tag) and child.name in _BLOCK_TAGS for child in children)
	return "".join(_normal_markup(child) for child in children if not (layout and _blank(child)))


def _normal_markup(node: PageElement) -> str:
	if isinstance(node, PreformattedString):
		return ""
	if isinstance(node, NavigableString):
		text = str(node) if node.find_parent("pre") is not None else _WHITESPACE.sub(" ", str(node))
		return escape(text, quote=False)
	if not isinstance(node, Tag):
		return ""
	attributes = "".join(f' {name}="{escape(_attr(node, name))}"' for name in sorted(node.attrs))
	if node.name in _VOID_TAGS:
		return f"<{node.name}{attributes}>"
	return f"<{node.name}{attributes}>{_normal_children(node)}</{node.name}>"


# Shared helpers.


def _flag(dropped: list[LossCode], code: LossCode) -> None:
	if code not in dropped:
		dropped.append(code)


def _lossy(dropped: list[LossCode]) -> bool:
	return any(code not in HIDDEN_LOSSES for code in dropped)


def _attr(tag: Tag, name: str) -> str:
	value = tag.get(name)
	if value is None:
		return ""
	if isinstance(value, str):
		return value
	return " ".join(value)


def _classes(tag: Tag) -> list[str]:
	return _attr(tag, "class").split()


def _style(tag: Tag) -> dict[str, str]:
	styles: dict[str, str] = {}
	for declaration in _attr(tag, "style").split(";"):
		name, _, value = declaration.partition(":")
		if name.strip() and value.strip():
			styles[name.strip().lower()] = value.strip().lower()
	return styles


def _scheme(address: str) -> str:
	try:
		return urlsplit(address).scheme.lower()
	except ValueError:
		return ""


def _hostname(url: str) -> str | None:
	try:
		return urlsplit(url).hostname
	except ValueError:
		return None


def _blank(node: PageElement) -> bool:
	return (
		isinstance(node, NavigableString)
		and not isinstance(node, PreformattedString)
		and not str(node).strip()
	)


def _sole_child(parent: Tag, node: PageElement) -> bool:
	return all(child is node or _blank(child) for child in parent.children)


def _block_or_none(node: PageElement | None) -> bool:
	return node is None or (isinstance(node, Tag) and node.name in _BLOCK_TAGS)


def _unify_newlines(text: str) -> str:
	return text.replace("\r\n", "\n").replace("\r", "\n")
