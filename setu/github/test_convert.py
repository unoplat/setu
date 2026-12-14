"""Task content between GitHub (Markdown) and Envision (the Task editor's HTML).

Pure conversions: no site data is read or written.
"""

from frappe.tests import UnitTestCase
from frappe.utils.html_utils import sanitize_html

from setu.github import convert

SITE = "https://envision.example.com"

# GitHub Markdown that must come back unchanged after GitHub → Envision → GitHub.
ROUND_TRIPS = {
	"headings": "# One\n\n###### Six",
	"inline": "**b** *i* ~~s~~ `c` [l](https://x.com)",
	"lists": "- a\n- b\n  - c\n\n3. three\n4. four",
	"code": "```python\nprint(1)\n```",
	"mermaid": "```mermaid\ngraph TD\nA-->B\n```",
	"table": "| a | b | c | d |\n| --- | :--- | :---: | ---: |\n| 1 | 2 | 3 | 4 |",
	"tasks": "- [ ] todo\n- [x] done\n  - [ ] child",
	"ordered_tasks": "1. [ ] first\n2. [x] second",
	"details": "<details open>\n<summary>Title</summary>\n\nBody **bold**\n\n</details>",
	"marks": "<ins>u</ins> <mark>m</mark> H<sub>2</sub>O x<sup>2</sup> <kbd>Ctrl</kbd>",
	"alerts": "\n\n".join(
		f"> [!{kind}]\n> text" for kind in ("NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION")
	),
	"math": "Euler $e^{i\\pi}+1=0$ here\n\n$$\n\\sum_{i=1}^n i\n$$",
	"not_math": "costs $5 and $10",
	"footnotes": "Text[^1] and more[^note].\n\n[^1]: First.\n[^note]: Second.",
	"images": '![alt](https://x.com/a.png)\n\n<img src="https://x.com/b.png" alt="b" width="300" height="200">',
	"image_in_details": '<details>\n<summary>Shot</summary>\n<img src="https://x.com/a.png" alt="a">\n</details>',
	"emoji": "Party 🎉",
}

# What the Task editor saves → the Markdown GitHub gets.
EDITOR_HTML = {
	"task list": (
		'<ol start="3" class="task-list" data-type="taskList">'
		'<li class="task-list-item" data-checked="true" data-type="taskItem">'
		'<label><input type="checkbox" checked><span></span></label><div><p>done</p>'
		'<ul class="task-list" data-type="taskList">'
		'<li class="task-list-item" data-checked="false" data-type="taskItem">'
		'<label><input type="checkbox"><span></span></label><div><p>sub</p></div></li>'
		"</ul></div></li></ol>",
		"3. [x] done\n\n   - [ ] sub",
	),
	"details": (
		'<details class="details" open=""><summary class="details-summary">Sum</summary>'
		'<div data-type="detailsContent" class="details-content"><p>body</p></div></details>',
		"<details open>\n<summary>Sum</summary>\n\nbody\n\n</details>",
	),
	"alert": (
		'<blockquote class="blockquote" data-alert="warning"><p>careful</p></blockquote>',
		"> [!WARNING]\n>\n> careful",
	),
	"math": (
		'<p>a <span class="katex" data-rte-text="x%5E2"></span> b</p>'
		'<pre><code class="language-math">x^2</code></pre>',
		"a $x^2$ b\n\n```math\nx^2\n```",
	),
	"footnote": (
		'<p>t<sup data-footnote-ref="1">1</sup></p>'
		'<section data-footnotes=""><div data-footnote="1"><p>note</p></div></section>',
		"t[^1]\n\n[^1]: note",
	),
	"table": (
		'<table><tbody><tr><th align="left"><p>a</p></th><th align="center"><p>b</p></th></tr>'
		'<tr><td align="left"><p>1</p></td><td align="center"><p>2</p></td></tr></tbody></table>',
		"| a | b |\n| :--- | :---: |\n| 1 | 2 |",
	),
	"marks": (
		"<p><ins>u</ins> <mark>m</mark> <kbd>K</kbd> <sub>s</sub> <sup>p</sup> <u>desk</u></p>",
		"<ins>u</ins> <mark>m</mark> <kbd>K</kbd> <sub>s</sub> <sup>p</sup> <ins>desk</ins>",
	),
	"image": (
		f'<div class="image"><img src="{SITE}/files/excalidraw-1.png" alt="x" width="200" height="100" align="right"></div>',
		f'<img src="{SITE}/files/excalidraw-1.png" alt="x" width="200" height="100" align="right">',
	),
}


class TestGitHubConvert(UnitTestCase):
	def test_github_markdown_round_trips(self):
		"""GitHub → Envision → GitHub keeps the content, loses nothing and is stable."""
		for name, markdown in ROUND_TRIPS.items():
			with self.subTest(name):
				inbound = convert.markdown_to_html(markdown)
				self.assertEqual(inbound["dropped"], [])
				outbound = convert.html_to_markdown(inbound["html"], site_url=SITE)
				self.assertEqual(outbound["dropped"], [])
				again = convert.markdown_to_html(outbound["markdown"])
				self.assertEqual(convert.html_digest(again["html"]), convert.html_digest(inbound["html"]))
				twice = convert.html_to_markdown(again["html"], site_url=SITE)["markdown"]
				self.assertEqual(
					convert.normalize_markdown(twice), convert.normalize_markdown(outbound["markdown"])
				)
		# An image on its own in a collapsed section stays a block image.
		html = convert.markdown_to_html(ROUND_TRIPS["image_in_details"])["html"]
		self.assertIn('<div class="image"><img', html)

	def test_editor_html_to_github_markdown(self):
		"""The editor's HTML, as saved and after Frappe sanitizes it, gives GitHub's Markdown."""
		for name, (html, markdown) in EDITOR_HTML.items():
			for stage, saved in (
				("editor", html),
				("description", sanitize_html(html, linkify=True)),
				("comment", convert.sanitize_comment_html(html)),
			):
				with self.subTest(f"{name} ({stage})"):
					result = convert.html_to_markdown(saved, site_url=SITE)
					self.assertEqual(result["markdown"], markdown)
					self.assertEqual(result["dropped"], [])

	def test_github_content_envision_cannot_keep_blocks_edit(self):
		cases = {
			"picture": '<picture><source media="(prefers-color-scheme: dark)" srcset="https://x.com/d.png">'
			'<img src="https://x.com/l.png" alt="t"></picture>',
			"unsupported_url": "[readme](../blob/main/README.md)",
			"html_comment": "visible <!-- hidden --> text",
			"summary_formatting": "<details>\n<summary><b>Bold</b></summary>\n\nbody\n\n</details>",
			"mixed_task_list": "- [ ] task\n- plain",
			"linked_image": "[![img](https://x.com/a.png)](https://x.com)",
			"raw_html": '<table><tr><td colspan="2">x</td></tr></table>',
		}
		for code, markdown in cases.items():
			with self.subTest(code):
				result = convert.markdown_to_html(markdown)
				self.assertIn(code, result["dropped"])
				self.assertEqual(convert.inbound_loss(result)["inbound_lossy"], 1)
		self.assertEqual(convert.inbound_loss(convert.markdown_to_html("plain"))["inbound_lossy"], 0)

	def test_envision_only_formatting_is_reported(self):
		cases = {
			"text_color": '<p><span style="color: red">red</span></p>',
			"alignment": '<p style="text-align: center">centred</p>',
			"private_attachment": f'<div class="image"><img src="{SITE}/private/files/a.png" alt="p"></div>',
			"local_url": '<p><a href="/app/task/T-1">task</a></p>',
			"inline_data_image": '<div class="image"><img src="data:image/png;base64,AAAA" alt="d"></div>',
		}
		for code, html in cases.items():
			with self.subTest(code):
				self.assertIn(code, convert.html_to_markdown(html, site_url=SITE)["dropped"])

	def test_issue_body_keeps_one_marker(self):
		first = convert.issue_body("<p>hello</p>", marker="TASK-00001")
		self.assertEqual(first["body"], "hello\n\n<!-- envision:TASK-00001 -->")
		same = convert.issue_body("<p>hello</p>", marker="TASK-00002", remote_body=first["body"])
		self.assertEqual(same["body"], first["body"])
		self.assertFalse(same["changed"])
		with self.assertRaises(ValueError):
			convert.add_marker("x", "not valid!")
