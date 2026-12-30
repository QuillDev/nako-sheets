# nako sheets

Opens giant spreadsheets and works out Excel formulas over them. Built in Blood on [Nako Native](https://github.com/QuillDev/nako-native).

```sh
git submodule update --init --recursive
blood pkg fetch
blood build sheets.desktop.main -o build/nako-sheets
cp -r desktop/fonts build/
build/nako-sheets FILE.xlsx
```

`windows/build.sh build/nako-sheets.exe` makes the Windows version as one file.

`blood build sheets.cli.main -o build/sheets` makes a command line version: `build/sheets FILE.csv '=SUM(F:F)'`.

`web/build.sh` makes the browser version as a static site in `build/web`. Files are read in the browser and never uploaded.
