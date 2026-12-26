import { createFakeGoogle } from '../tests/fakeGoogle';

createFakeGoogle().listen(Number(process.env.GOOGLE_PORT));
