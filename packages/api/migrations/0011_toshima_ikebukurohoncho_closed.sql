-- 0011: 廃止された池袋本町第一区民集会室（豊島区）を施設マスタから外す。
-- 施設 JSON から消しても Database ワークフローの upsert は行を消さないため、ここで消す。
DELETE FROM reservations WHERE institution_id = '1a0f6aea-2e9e-4e29-865a-ae1e696c1ef1';
DELETE FROM halls WHERE institution_id = '1a0f6aea-2e9e-4e29-865a-ae1e696c1ef1';
DELETE FROM institutions WHERE id = '1a0f6aea-2e9e-4e29-865a-ae1e696c1ef1';
DELETE FROM buildings WHERE id = 'ea503196-aeb4-4f2a-a765-f1e1049e9ae3';
