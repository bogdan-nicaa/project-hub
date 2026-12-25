# SPEC-002 · Lightweight Project Hub

Prioritate: înlocuiește ca direcție implicită automatizarea multi-agent din #7, fără să modifice aprobările vechi. #2 rămâne opțional; #5 și #6 sunt amânate. Nu se reiau lucrări din #7 prin această specificație.

1. Un panou reprezintă un plan. Fiecare fază este un card. Board și Plan sunt două proiecții ale acelorași date. Planned / In Progress / Done. Indicatori opționali, fără prompt sau lansare automată. Fluxul clasic rămâne separat pentru carduri vechi și aprobări explicite.
2. Faze native: descriere Markdown și checklist în același text. Progres derivat, actualizări cu revizie și istoric. Alternativ, se indică fișierul planului și secțiunea ca sursă; nu se sincronizează automat două copii ale textului.
3. Un agent principal poate înregistra planul într-o operațiune și actualiza propriile faze fără a ocoli aprobările clasice. Atribuirea nu pornește execuția. O investigație separată sau un review independent se solicită doar la nevoie.
4. Context: rezumat determinist și limitat din checkpoint-uri, decizii, progres și referințe. Fără transcrieri, fără citiri automate ale discului. Markdown local doar la alegerea utilizatorului; cuprins și secțiuni la cerere. Semnal explicit de impact asupra arhitecturii, nu rescriere automată.
5. Activity, Context și Skills accesate la cerere. Skill-uri mici, extensii separate. Fără apeluri la modele pentru proiecții sau actualizări de stare.

Acceptare: aceeași fază în Board/Plan; conflict fără suprascriere; progres și istoric consistente; schimbarea modelului nu necesită raport complet; zero execuții inițiate prin modificarea planului; datele și regulile clasice rămân intacte.
