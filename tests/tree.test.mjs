import { strict as assert } from "node:assert";
import test from "node:test";
import { groupColors, itemIcons, tree } from "../shared/contracts.ts";
import {
  canMove,
  groupPath,
  move,
  ordered,
  place,
  unreadBranches,
} from "../shared/tree.ts";

const base = {
  orders: {},
  groups: [
    { id: "one", title: "개발" },
    { id: "two", title: "배포" },
  ],
  parents: { one: "host", two: "one" },
};
const entries = new Map([
  ["host", { parent: "", title: "Demo" }],
  ["one", { parent: "", title: "개발" }],
  ["two", { parent: "", title: "배포" }],
  ["project", { parent: "host", title: "프로젝트" }],
  ["ws", { parent: "project", title: "워크스페이스" }],
]);
const natural = new Map([...entries].map(([id, e]) => [id, e.parent]));

test("읽지 않은 채팅은 드래그로 옮긴 표시 경로만 표시한다", () => {
  const parents = new Map([
    ["machine", ""],
    ["project", "machine"],
    ["ws", "project"],
    ["group", ""],
    ["subgroup", "group"],
    ["chat", "subgroup"],
    ["chat2", "subgroup"],
    ["chat3", ""],
  ]);
  assert.deepEqual(
    unreadBranches(["chat", "chat2", "chat3", "missing"], parents),
    new Set(["chat", "chat2", "chat3", "subgroup", "group"]),
  );
  assert.deepEqual(unreadBranches([], parents), new Set());
});

test("부모 누락과 순환, 깊은 중첩에서도 각 표시 조상을 한 번씩만 방문한다", () => {
  const parents = new Map([
    ["a", "b"],
    ["b", "a"],
    ["c", "removed"],
  ]);
  for (let i = 0; i < 10000; i++) {
    parents.set(String(i), i === 0 ? "" : String(i - 1));
  }
  const ids = [
    "a",
    "c",
    ...Array.from({ length: 10000 }, (_, i) => String(9999 - i)),
  ];
  const marked = unreadBranches(ids, parents);
  assert.equal(marked.size, 10003);
  assert.equal(marked.has("removed"), false);
  assert.equal(marked.has(""), false);
});

test("머신 아래 중첩 폴더로 이동하고 기본 프로젝트로 복귀", () => {
  const moved = move(base, "ws", "two", natural);
  assert.equal(
    groupPath("ws", moved, entries),
    "Demo › 개발 › 배포 › 워크스페이스",
  );
  assert.deepEqual(move(moved, "ws", "", natural), base);
});
test("기본 머신-프로젝트 계층을 포함해 순환 방지", () => {
  for (const destination of ["one", "two", "project"])
    assert.equal(canMove("host", destination, base, natural), false);
  assert.throws(() => move(base, "one", "two", natural));
  assert.throws(() => move(base, "ws", "missing", natural));
});
test("다른 그룹 아래 머신을 넣어도 실제 워크스페이스의 원래 경로가 보존됨", () => {
  const free = move(base, "one", "", natural);
  const moved = move(free, "host", "two", natural);
  assert.equal(
    groupPath("ws", moved, entries),
    "개발 › 배포 › Demo › 프로젝트 › 워크스페이스",
  );
});

test("드래그로 최상위에 놓는 것과 원래 머신으로 복귀를 구분한다", () => {
  const atRoot = place(base, "project", "", natural, ["host"]);
  assert.equal(groupPath("project", atRoot, entries), "프로젝트");
  assert.equal(
    groupPath("project", move(atRoot, "project", "", natural), entries),
    "Demo › 프로젝트",
  );
});
test("그룹·머신·프로젝트도 정렬하고 오프라인 형제의 위치를 보존한다", () => {
  const data = { ...base, orders: { "": ["offline", "host"] } };
  const next = place(data, "two", "", natural, ["host"], {
    id: "host",
    zone: "before",
  });
  assert.deepEqual(next.orders[""], ["offline", "two", "host"]);
  const after = place(next, "two", "", natural, ["two", "host"], {
    id: "host",
    zone: "after",
  });
  assert.deepEqual(after.orders[""], ["offline", "host", "two"]);
  assert.deepEqual(
    ordered(
      [{ id: "two" }, { id: "offline" }, { id: "host" }],
      after.orders[""],
    ).map((x) => x.id),
    after.orders[""],
  );
});
test("하위 그룹, 자기 자신, 사라진 드롭 대상에는 저장하지 않는다", () => {
  assert.throws(() => place(base, "host", "two", natural, []));
  assert.throws(() =>
    place(base, "ws", "", natural, ["host"], { id: "missing", zone: "after" }),
  );
  assert.deepEqual(base.parents, { one: "host", two: "one" });
});

test("아홉 가지 그룹 색상을 이동 후 호스트 설정에서 다시 읽을 수 있다", () => {
  const colors = [
    "red",
    "orange",
    "yellow",
    "green",
    "teal",
    "blue",
    "indigo",
    "purple",
    "pink",
  ];
  assert.deepEqual(groupColors, colors);
  assert.equal(tree.scope, "host");
  for (const color of colors) {
    const data = tree.schema.parse({
      ...base,
      groups: [{ ...base.groups[0], color }, base.groups[1]],
    });
    const moved = place(data, "one", "", natural, ["host"]);
    const restored = tree.schema.parse(JSON.parse(JSON.stringify(moved)));
    assert.deepEqual(restored.groups, data.groups);
    assert.equal(restored.groups[0].color, color);
  }
});

test("색상 없는 기존 그룹은 유지하고 지원하지 않는 색은 거부한다", () => {
  assert.deepEqual(tree.schema.parse(base), { ...base, readMarks: {} });
  assert.equal(
    tree.schema.safeParse({
      groups: [{ ...base.groups[0], color: "blueviolet" }],
    }).success,
    false,
  );
});

test("트리 아이콘은 기본 비어 있고 항목을 이동해도 원래 ID에 저장된다", () => {
  assert.equal(tree.schema.parse(base).icons, undefined);
  assert.equal(itemIcons.length, 13);
  for (const icon of itemIcons) {
    const icons = {
      one: icon,
      host: "Server",
      project: "BookMarked",
      ws: "PanelsTopLeft",
      chat: "MessageSquare",
    };
    const data = tree.schema.parse({ ...base, icons });
    const moved = move(data, "project", "two", natural);
    assert.deepEqual(
      tree.schema.parse(JSON.parse(JSON.stringify(moved))).icons,
      icons,
    );
  }
  assert.equal(
    tree.schema.safeParse({ ...base, icons: { host: "Unknown" } }).success,
    false,
  );
});
