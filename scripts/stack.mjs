import {randomBytes} from "node:crypto";
import {existsSync,mkdirSync,writeFileSync,readFileSync} from "node:fs";
import {parseEnv} from "node:util";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";

process.chdir(fileURLToPath(new URL("../",import.meta.url)));
const config=".runtime/stack.env";
mkdirSync(".runtime",{recursive:true,mode:0o700});
if(!existsSync(config)){
  const variables=["DB_PASSWORD","BROKER_PASSWORD","JWT_SECRET","INVENTORY_SERVICE_TOKEN","BOOKING_SERVICE_TOKEN","OPS_TOKEN"];
  const contents=variables.map(k=>k+"="+randomBytes(32).toString("hex")).join("\n");
  writeFileSync(config,contents+"\n",{flag:"wx",mode:0o600});
}
const mode=process.argv[2] || "up";
if(mode==="init") process.exit(0);
const commands={up:["up","--build","--detach","--wait","--wait-timeout","360"],down:["down"],status:["ps"],check:["config","--quiet"],logs:["logs","--tail","100"]};
if(!Object.hasOwn(commands,mode))throw Error("Use up, down, status, check, init or logs");
const settings=parseEnv(readFileSync(config,"utf8"));
const wsl=process.platform==="win32" && settings.DOCKER_WSL_UBUNTU==="1";
const args=["compose","--env-file",config,...commands[mode]];
const result=wsl
  ? spawnSync("wsl.exe",["-d","Ubuntu","-u","root","--","docker",...args],{stdio:"inherit"})
  : spawnSync("docker",args,{stdio:"inherit"});
if(result.error) console.error("Docker Compose is unavailable. Use npm start for configured native services.");
if(result.status===0 && mode==="up")console.log("Open http://localhost:"+((!wsl && process.env.WEB_PORT) || settings.WEB_PORT || 8080));
process.exitCode=result.status ?? 1;
