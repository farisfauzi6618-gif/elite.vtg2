// Temporary release step. Removed after the verified migration is deployed.
import {createClient} from '@libsql/client';
import {migrate} from './migration-core.mjs';
import {pathToFileURL} from 'node:url';
const migration='release_0035_malaysia_shipping.sql';
export async function releaseMalaysiaMigration(client){
 const directory=new URL('../migrations/',import.meta.url);
 const check=await migrate(client,directory,{check:true});
 if(check.pending.some(name=>name!==migration))throw Error('Unexpected pending migrations. Release stopped.');
 const result=await migrate(client,directory);
 const schema=await client.execute("SELECT COUNT(*) n FROM pragma_table_info('settings') WHERE name='malaysia_config'");
 if(Number(schema.rows[0].n)!==1)throw Error('Malaysia schema verification failed.');
 console.log('Verified Malaysia release migrations: '+result.pending.length+' / '+result.total);
 return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.env.VERCEL_ENV!=='production')throw Error('Migration release requires the production target.');
 const url=process.env.TURSO_DATABASE_URL;
 if(!url||new URL(url).hostname!=='elite-vtg2-production-vercel-icfg-la3rftfnkhyirwrkyi03mblm.aws-ap-south-1.turso.io')throw Error('Unexpected release database.');
 const client=createClient({url,authToken:process.env.TURSO_AUTH_TOKEN,intMode:'number'});
 try{await releaseMalaysiaMigration(client)}finally{client.close()}
}
