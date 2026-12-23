import "./env";
import { resetPin } from "@/lib/auth/flows";
import { closeDb, getDb } from "@/lib/db/client";
import { describeError } from "@/lib/http/describe-error";

function promptHidden(label: string): Promise<string> {
  const { stdin, stdout } = process;
  stdout.write(label);
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.resume();
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (error?: Error) => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n" || char === "\u0004") return finish();
        if (char === "\u0003") return finish(new Error("Cancelled"));
        if (char === "\u007f" || char === "\b") value = Array.from(value).slice(0, -1).join("");
        else if (char >= " ") value += char;
      }
    };
    stdin.on("data", onData);
  });
}

async function readPiped(): Promise<string> {
  let input = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) input += chunk;
  return input.split(/\r?\n/)[0] ?? "";
}

async function readPin(): Promise<string> {
  if (process.argv.includes("--stdin")) return readPiped();
  if (!process.stdin.isTTY) throw new Error("No terminal; pipe the PIN and pass --stdin.");
  const pin = await promptHidden("New PIN: ");
  if (pin !== (await promptHidden("Repeat PIN: "))) throw new Error("The PINs do not match.");
  return pin;
}

async function main(): Promise<void> {
  getDb(); // Fail on a missing database before asking for the PIN.
  await resetPin(await readPin());
  console.log("PIN saved. All sessions and trusted devices were removed and lockouts cleared.");
}

main()
  .catch((error) => {
    console.error(describeError(error).split("\n")[0]);
    process.exitCode = 1;
  })
  .finally(closeDb);
