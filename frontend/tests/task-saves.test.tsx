import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { expect, it, vi } from "vite-plus/test"
import { page } from "vite-plus/test/browser"

import { useAutosaveForm } from "@/lib/autosave"
import { useMoveTask, type TaskSummary } from "@/lib/tasks"

import { mount } from "./mount"

const { post } = vi.hoisted(() => ({ post: vi.fn() }))
vi.mock("@/lib/frappe-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/frappe-query")>()),
  useFrappe: () => ({ call: { post } }),
}))
vi.mock("@tanstack/react-router", () => ({
  useBlocker: () => ({ status: "idle" }),
}))

const saved = { parent: "original" }
const invalidParent = { httpStatus: 417, message: "Invalid parent" }

function ParentPicker({
  save,
  onRefused,
}: {
  save: (changes: Partial<typeof saved>) => Promise<typeof saved>
  onRefused: () => void
}) {
  const { form, listeners } = useAutosaveForm({ saved, save, onRefused })
  return (
    <form.Field name="parent" listeners={listeners.picked}>
      {(field) => (
        <select
          aria-label="Parent"
          value={field.state.value}
          onChange={(event) => field.handleChange(event.target.value)}
        >
          <option>original</option>
          <option>invalid</option>
          <option>new</option>
        </select>
      )}
    </form.Field>
  )
}

it("saves the newer picker choice when an earlier request is rejected", async () => {
  const first = Promise.withResolvers<typeof saved>()
  const save = vi
    .fn()
    .mockReturnValueOnce(first.promise)
    .mockResolvedValue({ parent: "new" })
  const refused = vi.fn()
  mount(<ParentPicker save={save} onRefused={refused} />)
  const picker = page.getByRole("combobox", { name: "Parent" })
  await picker.selectOptions("invalid")
  await expect.poll(() => save.mock.calls).toEqual([[{ parent: "invalid" }]])
  await picker.selectOptions("new")
  first.reject(invalidParent)
  await expect
    .poll(() => save.mock.calls)
    .toEqual([[{ parent: "invalid" }], [{ parent: "new" }]])
  await expect.element(picker).toHaveValue("new")
  expect(refused).not.toHaveBeenCalled()
})

it("still rolls back and reports a rejected choice if it hasn't changed", async () => {
  const refused = vi.fn()
  mount(
    <ParentPicker
      save={vi.fn().mockRejectedValue(invalidParent)}
      onRefused={refused}
    />
  )
  const picker = page.getByRole("combobox", { name: "Parent" })
  await picker.selectOptions("invalid")
  await expect.poll(() => refused.mock.calls.length).toBe(1)
  await expect.element(picker).toHaveValue("original")
})

const boardKey = ["tasks", "board"]
function task(name: string): TaskSummary {
  return {
    name,
    subject: name,
    status: "Open",
    priority: null,
    type: "Task",
    exp_start_date: null,
    exp_end_date: null,
    assignees: [],
    _user_tags: null,
    envision_milestone: null,
    envision_module: null,
    parent_task: null,
    is_group: 1,
  }
}

function BoardMoves({ a, b }: { a: TaskSummary; b: TaskSummary }) {
  const move = useMoveTask(boardKey)
  return (
    <button
      onClick={() => {
        void move(a, { status: "Working" })
        void move(a, { status: "Completed" })
        void move(b, { status: "Working" })
      }}
    >
      Move cards
    </button>
  )
}

it("queues moves of one task without blocking a different task", async () => {
  const client = new QueryClient()
  const a = task("A")
  const b = task("B")
  client.setQueryData(boardKey, [a, b])
  const first = Promise.withResolvers<void>()
  post.mockReturnValueOnce(first.promise).mockResolvedValue({})
  mount(
    <QueryClientProvider client={client}>
      <BoardMoves a={a} b={b} />
    </QueryClientProvider>
  )
  await page.getByRole("button", { name: "Move cards" }).click()
  const requests = () => post.mock.calls.map(([, body]) => body)
  await expect.poll(requests).toEqual([
    { name: "A", status: "Working" },
    { name: "B", status: "Working" },
  ])
  first.resolve()
  await expect.poll(() => client.isMutating()).toBe(0)
  expect(requests()).toEqual([
    { name: "A", status: "Working" },
    { name: "B", status: "Working" },
    { name: "A", status: "Completed" },
  ])
  client.clear()
})
