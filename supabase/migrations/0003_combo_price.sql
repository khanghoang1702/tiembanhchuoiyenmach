-- Giá combo (1 Cacao + 1 Truyền thống), đồng. Lúc bán chia đều cho 2 ổ.
insert into app_settings (key, value) values ('combo_price', '0')
on conflict (key) do nothing;
