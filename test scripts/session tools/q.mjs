import { ev, close } from './drive.mjs';
console.log(await ev(process.argv[2]));
close();
