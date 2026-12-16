begin;
do $$ begin
  assert qnlbc_private.bible_verse_body('both','John 3:16','Juan 3:16','English','Tagalog') = E'John 3:16 (KJV)\nEnglish';
  assert qnlbc_private.bible_verse_body('tl','John 3:16','Juan 3:16','English','Tagalog') = E'John 3:16 (KJV)\nEnglish';
end $$;
rollback;
