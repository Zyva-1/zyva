/** Makes the key pair that phone/browser push needs. Run `npm run vapid`, then paste the 3 lines into .env.local (and your host's env). */
import webpush from 'web-push';
const k = webpush.generateVAPIDKeys();
console.log('\nAdd these to .env.local (keep the private key secret, never share it):\n');
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${k.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${k.privateKey}`);
console.log('VAPID_SUBJECT=mailto:you@yourdomain.com\n');
console.log('Then restart the site AND the worker. Generate the keys once: changing them later logs everyone out of push.\n');
