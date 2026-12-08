import { schoolHeaders } from '@/lib/school-registration/headers';
export function GET() {
  return new Response(
    `(async()=>{const match=/^#invite=([A-Za-z0-9_-]{43})$/.exec(location.hash);history.replaceState(null,'','/school-invite');try{if(!match)throw Error();const r=await fetch('/api/school-registration/exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:match[1]}),credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Error();location.replace('/school-registration');}catch{document.getElementById('status').textContent='This invitation is unavailable. Ask your school or MentoraLM Support for help.';}})();`,
    {
      headers: {
        ...schoolHeaders,
        'Content-Type': 'text/javascript; charset=utf-8',
      },
    },
  );
}
