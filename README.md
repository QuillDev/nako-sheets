# nako sheets

Opens giant spreadsheets and works out Excel formulas over them. Built in Blood on [Nako Native](https://github.com/QuillDev/nako-native).

```sh
git submodule update --init --recursive
blood pkg fetch
blood build sheets.desktop.main -o build/nako-sheets
build/nako-sheets FILE.xlsx
```

`blood build sheets.cli.main -o build/sheets` makes a command line version: `build/sheets FILE.csv '=SUM(F:F)'`.
