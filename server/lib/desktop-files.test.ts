import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"

import type * as Files from "./desktop-files"

const f = (await import(
  new URL("./desktop-files.ts", import.meta.url).href
)) as typeof Files

test("paths resolve under home only", () => {
  assert.deepEqual(f.resolveDesktopPath("~/Downloads/a.pdf"), {
    ok: true,
    path: "/home/agent/Downloads/a.pdf",
  })
  assert.deepEqual(f.resolveDesktopPath("notes/x.md"), {
    ok: true,
    path: "/home/agent/notes/x.md",
  })
  assert.deepEqual(f.resolveDesktopPath("/home/agent/Inbox/"), {
    ok: true,
    path: "/home/agent/Inbox",
  })
  for (const bad of [
    "/etc/passwd",
    "~/../root/.ssh",
    "../../etc",
    "/home/agentx/a",
    "",
    "a\nb",
  ]) {
    assert.equal(f.resolveDesktopPath(bad).ok, false, bad)
  }
  assert.equal(
    f.displayPath("/home/agent/Downloads/a.pdf"),
    "~/Downloads/a.pdf"
  )
})

test("file names cannot become paths", () => {
  assert.equal(f.safeFileName("../../etc/passwd"), "passwd")
  assert.equal(f.safeFileName("..\\..\\boot.ini"), "boot.ini")
  assert.equal(f.safeFileName(".bashrc"), "bashrc")
  assert.equal(f.safeFileName("rep\nort.pdf"), "report.pdf")
  assert.equal(f.safeFileName("..."), "upload")
})

test("list output parses into sorted entries", () => {
  const out =
    "f\t120\t1700000000.5\tb.txt\nd\t4096\t1700000100\tsub\nf\t9\t1700000200\ta\tb.csv\n\n"
  const list = f.parseList(out)
  assert.equal(list[0]?.name, "sub")
  assert.equal(list[0]?.kind, "dir")
  assert.equal(list[1]?.name, "a\tb.csv")
  assert.equal(list[2]?.size, 120)
})

test("signed links verify, expire and resist tampering", () => {
  const token = f.signFileLink("s3cret", {
    userId: "u1",
    path: "/home/agent/Downloads/a.pdf",
    exp: 2000,
  })
  assert.deepEqual(f.verifyFileLink("s3cret", token, 1000), {
    userId: "u1",
    path: "/home/agent/Downloads/a.pdf",
  })
  assert.equal(f.verifyFileLink("s3cret", token, 2001), null)
  assert.equal(f.verifyFileLink("other", token, 1000), null)
  const forged = f.signFileLink("s3cret", {
    userId: "u1",
    path: "/etc/shadow",
    exp: 2000,
  })
  assert.equal(f.verifyFileLink("s3cret", forged, 1000), null)
  const [body] = token.split(".")
  assert.equal(f.verifyFileLink("s3cret", `${body}.AAAA`, 1000), null)
})

/* Run the generated shell for real against a temp dir that stands in for home. */
function sh(script: string, home: string, stdin?: string) {
  const swapped = script.replaceAll("/home/agent", home)
  try {
    const stdout = execFileSync("bash", ["-c", swapped], {
      input: stdin,
      encoding: "utf8",
    })
    return { code: 0, stdout }
  } catch (error) {
    const e = error as { status: number; stdout: string }
    return { code: e.status, stdout: e.stdout }
  }
}

const hasGnuTools = (() => {
  try {
    execFileSync(
      "bash",
      [
        "-c",
        "realpath -m / && find / -maxdepth 0 -printf '' && stat -c %s / && base64 -w0 /dev/null",
      ],
      { stdio: "ignore" }
    )
    return true
  } catch {
    return false
  }
})()

test(
  "shell commands round-trip bytes and refuse symlink escapes",
  { skip: !hasGnuTools && "needs GNU coreutils" },
  () => {
    const root = mkdtempSync(join(tmpdir(), "scorci-files-"))
    const home = join(root, "home")
    mkdirSync(join(home, "Downloads"), { recursive: true })
    writeFileSync(join(root, "secret.txt"), "outside")
    symlinkSync(join(root, "secret.txt"), join(home, "Downloads", "link.txt"))

    const bytes = Buffer.from([0, 1, 2, 250, 251, 252])
    const w = sh(
      f.writeCommand("/home/agent/Inbox/bin.dat", true),
      home,
      bytes.toString("base64")
    )
    assert.equal(w.code, 0)
    assert.equal(w.stdout.trim(), "6")
    const r = sh(f.readCommand("/home/agent/Inbox/bin.dat", 100), home)
    assert.equal(r.code, 0)
    assert.deepEqual(f.parseRead(r.stdout).bytes, bytes)

    assert.equal(
      sh(f.readCommand("/home/agent/Downloads/link.txt", 100), home).code,
      f.EXIT_OUTSIDE_HOME
    )
    assert.equal(
      sh(f.readCommand("/home/agent/Inbox/bin.dat", 3), home).code,
      f.EXIT_TOO_LARGE
    )
    assert.equal(
      sh(f.readCommand("/home/agent/nope", 3), home).code,
      f.EXIT_NOT_FOUND
    )
    assert.equal(
      sh(f.writeCommand("/home/agent/Inbox/bin.dat", false), home, "AA==").code,
      6
    )

    const l = sh(f.listCommand("/home/agent/Inbox"), home)
    assert.equal(l.code, 0)
    assert.equal(f.parseList(l.stdout)[0]?.name, "bin.dat")
  }
)
