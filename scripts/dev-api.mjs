// Runs the Rust API for development, with the settings in server/.env.
import { spawn } from 'node:child_process';

const env = { RUST_API_PORT: process.env.PORT || '8000', ...process.env };
spawn('cargo', ['run'], { cwd: new URL('../server-rs', import.meta.url), env, stdio: 'inherit' }).on('exit', (code) => process.exit(code ?? 1));
