(()=>{
  const parts=location.pathname.split('/').filter(Boolean);
  let file=parts.length?parts[parts.length-1]:'index';
  if(file.endsWith('.html'))file=file.slice(0,-5);
  document.querySelectorAll('.cs-link[href]').forEach(link=>{
    let target=(link.getAttribute('href')||'').split('/').pop()||'index';
    if(target.endsWith('.html'))target=target.slice(0,-5);
    const active=target===file||(file===''&&target==='index');
    link.classList.toggle('active',active);
    if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  });
})();